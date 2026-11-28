import "server-only"
import { randomUUID } from "node:crypto"
import type { ClientSession, Db } from "mongodb"
import { connectDatabase } from "@workspace/database/server"
import type { DatabaseConfig } from "@workspace/database/config"
import { moneyFromMinor } from "@workspace/commerce/money"
import { readPublicMarket } from "@workspace/commerce/markets/public"
import { isMarketId } from "@workspace/commerce/markets/server"
import { quoteOffers, readStorePricing } from "@workspace/commerce/pricing/public"
import { cartOfferViews } from "@workspace/commerce/catalog/offers/references"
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
  simulatedOrders,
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
    next: string | null,
    session?: ClientSession,
    checkoutOffers?: Awaited<ReturnType<typeof cartOfferViews>>
  ): Promise<CartView> {
    const market = cart?.marketId
        ? await readPublicMarket(
            db,
            cart.marketId,
            locale,
            config.locales,
            session
          )
        : null,
      currency =
        (await readStorePricing(db, session))?.currency ??
        cart?.currency ??
        null
    const offers =
      checkoutOffers ??
      (await cartOfferViews(
        db,
        rows.map((row) => row.offerId),
        locale,
        session
      ))
    const quotes =
      market && currency
        ? await quoteOffers(
            db,
            rows.map((row) => row.offerId),
            market.id,
            currency,
            locale,
            config.locales,
            session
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
          requiresShipping: offer ? offer.mode !== "digital" : undefined,
        }
      }),
    }
  }
  return {
    async checkoutQuote(
      locale: string,
      expectedRevision: number,
      session: ClientSession,
      lockForOrder = true
    ) {
      revision(expectedRevision)
      if (!config.locales.includes(locale) || !session.inTransaction())
        throw new CartError("invalid")
      const { db, userId } = await read()
      const cart = await cartRecords(db).findOne({ userId }, { session })
      if (!cart || cart.revision !== expectedRevision)
        throw new CartError("conflict")
      // A concurrent cart edit must conflict with the checkout snapshot.
      if (lockForOrder)
        await cartRecords(db).updateOne(
          { _id: cart._id },
          { $inc: { referenceRevision: 1 } },
          { session }
        )
      const lines = []
      let after: string | undefined
      let market: CartView["market"] = null
      let currency: string | null = null
      let subtotal = 0n
      do {
        const rows: CartLineRecord[] = await cartLines(db)
          .find(
            { cartId: cart._id, ...(after ? { _id: { $gt: after } } : {}) },
            { session }
          )
          .sort({ _id: 1 })
          .limit(CART_LIMITS.pageSize)
          .toArray()
        const offers = await cartOfferViews(
          db,
          rows.map(({ offerId }) => offerId),
          locale,
          session
        )
        const page = await resolve(
          db,
          locale,
          cart,
          rows,
          null,
          session,
          offers
        )
        market = page.market
        currency = page.currency
        for (const line of page.lines) {
          const offer = offers.find(({ id }) => id === line.offerId)
          if (!offer || !line.available || !line.unit || !line.line)
            throw new CartError("unavailable")
          subtotal += BigInt(line.line.minor)
          lines.push({
            offerId: offer.id,
            itemId: offer.itemId,
            variantId: offer.variantId,
            mode: offer.mode,
            ...("digitalFile" in offer && offer.digitalFile ? { digitalFile: offer.digitalFile } : {}),
            name: offer.productName,
            offerName: offer.name,
            choices: offer.choices,
            quantity: line.quantity,
            unitPrice: line.unit,
          })
        }
        after =
          rows.length === CART_LIMITS.pageSize ? rows.at(-1)?._id : undefined
      } while (after)
      if (!market || !currency || !lines.length)
        throw new CartError("unavailable")
      return {
        cartId: cart._id,
        market,
        lines,
        subtotal: moneyFromMinor(subtotal.toString(), currency),
      }
    },
    async getRevision() {
      const { db, userId } = await read()
      const cart = await cartRecords(db).findOne(
        { userId },
        { projection: { revision: 1 } }
      )
      return cart?.revision ?? 0
    },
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
    async simulateCheckout(
      locale: string,
      expectedRevision: number,
      destination: string
    ) {
      revision(expectedRevision)
      if (
        !config.locales.includes(locale) ||
        typeof destination !== "string" ||
        !destination.trim() ||
        destination.length > CART_LIMITS.deliveryAddressLength
      )
        throw new CartError("invalid")
      const { db, client, userId } = await read()
      const now = new Date()
      return client.withSession((session) =>
        session.withTransaction(async () => {
          const cart = await cartRecords(db).findOne({ userId }, { session })
          if (!cart) throw new CartError("unavailable")
          const orders = simulatedOrders(db)
          const id = JSON.stringify([cart._id, expectedRevision])
          const existing = await orders.findOne(
            { _id: id, userId },
            { session }
          )
          if (existing) {
            if (existing.destination !== destination.trim())
              throw new CartError("conflict")
            return { id: existing.reference }
          }
          const locked = await cartRecords(db).updateOne(
            { _id: cart._id, userId, revision: expectedRevision },
            { $inc: { revision: 1 }, $set: { updatedAt: now } },
            { session }
          )
          if (!locked.matchedCount) throw new CartError("conflict")
          const lines: CartView["lines"] = []
          let after: string | null = null
          do {
            const rows: CartLineRecord[] = await cartLines(db)
              .find(
                { cartId: cart._id, ...(after ? { _id: { $gt: after } } : {}) },
                { session }
              )
              .sort({ _id: 1 })
              .limit(CART_LIMITS.pageSize)
              .toArray()
            if (!rows.length) break
            const page = await resolve(db, locale, cart, rows, null, session)
            if (!page.market || page.lines.some((line) => !line.available))
              throw new CartError("unavailable")
            lines.push(...page.lines)
            after =
              rows.length === CART_LIMITS.pageSize ? rows.at(-1)!._id : null
          } while (after)
          const first = lines[0]?.line
          if (!first || !cart.marketId) throw new CartError("unavailable")
          let total = 0n
          for (const line of lines) {
            if (
              !line.line ||
              line.line.currency !== first.currency ||
              line.line.scale !== first.scale
            )
              throw new CartError("unavailable")
            total += BigInt(line.line.minor)
          }
          const reference = randomUUID()
          await orders.insertOne(
            {
              _id: id,
              reference,
              userId,
              marketId: cart.marketId,
              destination: destination.trim(),
              lines,
              subtotal: moneyFromMinor(
                total.toString(),
                first.currency,
                first.scale
              ),
              payment: "simulated",
              shipping: "simulated",
              createdAt: now,
            },
            { session }
          )
          await cartLines(db).deleteMany({ cartId: cart._id }, { session })
          return { id: reference }
        })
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
            const settings = await readStorePricing(db, session)
            const currency = settings?.currency ?? input.currency
            if (
              !market ||
              (
                await quoteOffers(
                  db,
                  [input.offerId],
                  market.id,
                  currency,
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
                (!settings && current.currency !== currency)) &&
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
                  currency,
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
      const settings = await readStorePricing(db)
      if (
        !market ||
        (!settings && !market.displayCurrencies.includes(currency))
      )
        throw new CartError("unavailable")
      const cart = await ensure(db, userId)
      const changed = await cartRecords(db).updateOne(
        { _id: cart._id, userId, revision: expectedRevision },
        {
          $set: {
            marketId,
            currency: settings?.currency ?? currency,
            updatedAt: new Date(),
          },
          $inc: { revision: 1 },
        }
      )
      if (!changed.matchedCount) throw new CartError("conflict")
      return { revision: expectedRevision + 1, country: market.country }
    },
  }
}
