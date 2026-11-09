import "server-only"
import { randomUUID } from "node:crypto"
import type { Db } from "mongodb"
import { connectDatabase } from "@workspace/database/server"
import type { DatabaseConfig } from "@workspace/database/config"
import { moneyFromMinor } from "@workspace/money"
import { readPublicMarket } from "@workspace/markets/public"
import { isMarketId } from "@workspace/markets/server"
import { quoteOffers } from "@workspace/pricing/public"
import { cartOfferViews } from "@workspace/catalog/offers/references"
import {
  CART_LIMITS,
  CartError,
  type AddCartInput,
  type CartView,
} from "./contracts.ts"
import {
  cartRecords,
  cartLines,
  cartOperations,
  cartState,
  type CartLineRecord,
} from "./records.ts"
function quantity(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0
}
function revision(value: unknown) {
  if (!Number.isSafeInteger(value) || (value as number) < 0)
    throw new CartError("invalid")
}
export function createCartService(config: {
  database: DatabaseConfig
  locales: readonly string[]
  authorize: () => Promise<string | null>
}) {
  async function read() {
    const userId = await config.authorize()
    if (!userId) throw new CartError("unauthenticated")
    const connection = await connectDatabase(config.database)
    if (
      !(await cartState(connection.db).findOne({ _id: "carts", ready: true }))
    )
      throw new CartError("notInitialized")
    return { ...connection, userId }
  }
  async function ensure(db: Db, userId: string) {
    try {
      const row = await cartRecords(db).findOneAndUpdate(
        { userId },
        {
          $setOnInsert: {
            _id: randomUUID(),
            userId,
            revision: 0,
            marketId: null,
            currency: null,
            updatedAt: new Date(),
          },
        },
        { upsert: true, returnDocument: "after" }
      )
      if (!row) throw new CartError("unavailable")
      return row
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === 11000
      ) {
        const row = await cartRecords(db).findOne({ userId })
        if (row) return row
      }
      throw error
    }
  }
  async function resolve(
    db: Db,
    locale: string,
    cart: Awaited<ReturnType<typeof ensure>> | null,
    rows: CartLineRecord[],
    next: string | null
  ): Promise<CartView> {
    const market = cart?.marketId
        ? await readPublicMarket(db, cart.marketId, locale, config.locales)
        : null,
      currency = cart?.currency ?? null
    const offers = await cartOfferViews(
      db,
      rows.map((row) => row.offerId),
      locale
    )
    const quotes =
      market && currency && market.displayCurrencies.includes(currency)
        ? await quoteOffers(
            db,
            rows.map((row) => row.offerId),
            market.id,
            currency,
            locale,
            config.locales
          )
        : []
    return {
      revision: cart?.revision ?? 0,
      market,
      currency,
      next,
      lines: rows.map((row) => {
        const offer = offers.find((value) => value.id === row.offerId),
          quote = quotes.find((value) => value.offerId === row.offerId)
        let line = null
        if (quote && quantity(row.quantity)) {
          try {
            line = moneyFromMinor(
              (BigInt(quote.money.minor) * BigInt(row.quantity)).toString(),
              quote.money.currency,
              quote.money.scale
            )
          } catch {
            line = null
          }
        }
        return {
          offerId: row.offerId,
          quantity: row.quantity,
          name: offer?.name ?? null,
          productName: offer?.productName ?? null,
          choices: offer?.choices ?? [],
          unit: quote?.money ?? null,
          line,
          available: Boolean(offer && line),
        }
      }),
    }
  }
  return {
    async get(locale: string, after: string | null = null): Promise<CartView> {
      if (
        !config.locales.includes(locale) ||
        (after !== null && !isMarketId(after))
      )
        throw new CartError("invalid")
      const { db, userId } = await read(),
        cart = await cartRecords(db).findOne({ userId })
      if (!cart) return resolve(db, locale, null, [], null)
      const rows = await cartLines(db)
        .find({ cartId: cart._id, ...(after ? { _id: { $gt: after } } : {}) })
        .sort({ _id: 1 })
        .limit(CART_LIMITS.pageSize + 1)
        .toArray()
      const page = rows.slice(0, CART_LIMITS.pageSize)
      return resolve(
        db,
        locale,
        cart,
        page,
        rows.length > CART_LIMITS.pageSize ? page.at(-1)!._id : null
      )
    },
    async add(locale: string, raw: unknown) {
      if (
        !config.locales.includes(locale) ||
        !raw ||
        typeof raw !== "object" ||
        Array.isArray(raw)
      )
        throw new CartError("invalid")
      const data = raw as Record<string, unknown>
      if (
        Object.keys(data).some(
          (key) =>
            ![
              "offerId",
              "marketId",
              "currency",
              "quantity",
              "operationId",
            ].includes(key)
        ) ||
        !isMarketId(data.offerId) ||
        !isMarketId(data.marketId) ||
        !isMarketId(data.operationId) ||
        typeof data.currency !== "string" ||
        !quantity(data.quantity)
      )
        throw new CartError("invalid")
      const input = data as AddCartInput,
        { db, client, userId } = await read()
      const cart = await ensure(db, userId),
        fingerprint = JSON.stringify([
          input.offerId,
          input.marketId,
          input.currency,
          input.quantity,
        ])
      return client.withSession((session) =>
        session.withTransaction(
          async () => {
            await cartRecords(db).updateOne(
              { _id: cart._id, userId },
              { $inc: { referenceRevision: 1 } },
              { session }
            )
            const current = await cartRecords(db).findOne(
              { _id: cart._id, userId },
              { session }
            )
            if (!current) throw new CartError("conflict")
            const applied = await cartOperations(db).findOne(
              { cartId: cart._id, operationId: input.operationId },
              { session }
            )
            if (applied) {
              if (applied.fingerprint !== fingerprint)
                throw new CartError("invalid")
              return { revision: current.revision }
            }
            const market = await readPublicMarket(
              db,
              input.marketId,
              locale,
              config.locales,
              session
            )
            if (
              !market ||
              !market.displayCurrencies.includes(input.currency) ||
              (
                await quoteOffers(
                  db,
                  [input.offerId],
                  market.id,
                  input.currency,
                  locale,
                  config.locales,
                  session
                )
              ).length !== 1
            )
              throw new CartError("unavailable")
            if (
              current.marketId &&
              (current.marketId !== input.marketId ||
                current.currency !== input.currency) &&
              (await cartLines(db).findOne(
                { cartId: cart._id },
                { session, projection: { _id: 1 } }
              ))
            )
              throw new CartError("marketConflict")
            const line = await cartLines(db).findOne(
                { cartId: cart._id, offerId: input.offerId },
                { session }
              ),
              count = (line?.quantity ?? 0) + input.quantity
            if (!quantity(count)) throw new CartError("invalid")
            await cartLines(db).updateOne(
              { cartId: cart._id, offerId: input.offerId },
              {
                $setOnInsert: {
                  _id: randomUUID(),
                  cartId: cart._id,
                  offerId: input.offerId,
                },
                $set: { quantity: count },
              },
              { upsert: true, session }
            )
            await cartRecords(db).updateOne(
              { _id: cart._id, userId },
              {
                $set: {
                  marketId: input.marketId,
                  currency: input.currency,
                  updatedAt: new Date(),
                },
                $inc: { revision: 1 },
              },
              { session }
            )
            await cartOperations(db).insertOne(
              {
                _id: randomUUID(),
                cartId: cart._id,
                operationId: input.operationId,
                fingerprint,
              },
              { session }
            )
            return { revision: current.revision + 1 }
          },
          { readPreference: "primary" }
        )
      )
    },
    async setQuantity(
      offerId: string,
      expectedRevision: number,
      count: number
    ) {
      if (!isMarketId(offerId) || !quantity(count))
        throw new CartError("invalid")
      revision(expectedRevision)
      const { db, client, userId } = await read()
      return client.withSession((session) =>
        session.withTransaction(
          async () => {
            const cart = await cartRecords(db).findOneAndUpdate(
              { userId, revision: expectedRevision },
              { $inc: { revision: 1 }, $set: { updatedAt: new Date() } },
              { session, returnDocument: "after" }
            )
            if (!cart) throw new CartError("conflict")
            if (
              !(
                await cartLines(db).updateOne(
                  { cartId: cart._id, offerId },
                  { $set: { quantity: count } },
                  { session }
                )
              ).matchedCount
            )
              throw new CartError("invalid")
            return { revision: cart.revision }
          },
          { readPreference: "primary" }
        )
      )
    },
    async remove(offerId: string, expectedRevision: number) {
      if (!isMarketId(offerId)) throw new CartError("invalid")
      revision(expectedRevision)
      const { db, client, userId } = await read()
      return client.withSession((session) =>
        session.withTransaction(
          async () => {
            const cart = await cartRecords(db).findOneAndUpdate(
              { userId, revision: expectedRevision },
              { $inc: { revision: 1 }, $set: { updatedAt: new Date() } },
              { session, returnDocument: "after" }
            )
            if (!cart) throw new CartError("conflict")
            if (
              !(
                await cartLines(db).deleteOne(
                  { cartId: cart._id, offerId },
                  { session }
                )
              ).deletedCount
            )
              throw new CartError("invalid")
            return { revision: cart.revision }
          },
          { readPreference: "primary" }
        )
      )
    },
    async changeMarket(
      locale: string,
      expectedRevision: number,
      marketId: string,
      currency: string
    ) {
      revision(expectedRevision)
      if (
        !config.locales.includes(locale) ||
        !isMarketId(marketId) ||
        typeof currency !== "string"
      )
        throw new CartError("invalid")
      const { db, userId } = await read()
      const market = await readPublicMarket(
        db,
        marketId,
        locale,
        config.locales
      )
      if (!market || !market.displayCurrencies.includes(currency))
        throw new CartError("unavailable")
      const cart = await ensure(db, userId)
      const changed = await cartRecords(db).updateOne(
        { _id: cart._id, userId, revision: expectedRevision },
        {
          $set: { marketId, currency, updatedAt: new Date() },
          $inc: { revision: 1 },
        }
      )
      if (!changed.matchedCount) throw new CartError("conflict")
      return { revision: expectedRevision + 1, country: market.country }
    },
  }
}
