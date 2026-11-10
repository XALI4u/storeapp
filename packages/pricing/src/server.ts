import "server-only"
import { randomUUID } from "node:crypto"
import { CAPABILITIES as C, type Capability } from "@workspace/auth/access"
import type { DatabaseConfig } from "@workspace/database/config"
import { connectDatabase } from "@workspace/database/server"
import { parseMoney, moneyFromMinor } from "@workspace/money"
import {
  marketRecords,
  marketState,
  marketPriceReferences,
} from "@workspace/markets/records"
import { isMarketId } from "@workspace/markets/server"
import {
  lockPriceOffer,
  offerPriceReferences,
  priceOfferLabels,
} from "@workspace/catalog/offers/references"
import {
  DEFAULT_PRICE_MARKET,
  PRICE_LIMITS,
  PriceError,
  type PriceView,
  type PriceInput,
} from "./contracts.ts"
import { priceRecords, priceState, type PriceRecord } from "./records.ts"
const view = (row: PriceRecord): PriceView => ({
  id: row._id,
  offerId: row.offerId,
  marketId: row.marketId,
  money: moneyFromMinor(row.minor, row.currency, row.scale),
  enabled: row.enabled,
  revision: row.revision,
})
export function createPricingService(config: {
  database: DatabaseConfig
  authorize: (required: readonly Capability[]) => Promise<string>
}) {
  async function read(required: readonly Capability[]) {
    const userId = await config.authorize(required)
    return { ...(await connectDatabase(config.database)), userId }
  }
  return {
    async offer(id: string) {
      if (!isMarketId(id)) throw new PriceError("invalid")
      const { db } = await read([C.pricingRead])
      const [row] = await priceOfferLabels(db, [id])
      return row ? { id: row._id, labels: row.labels } : null
    },
    async list(after: string | null = null, offerId: string | null = null) {
      if (
        (after !== null && !isMarketId(after)) ||
        (offerId !== null && !isMarketId(offerId))
      )
        throw new PriceError("invalid")
      const { db } = await read([C.pricingRead])
      const rows = await priceRecords(db)
        .find({
          ...(after ? { _id: { $gt: after } } : {}),
          ...(offerId ? { offerId } : {}),
        })
        .sort({ _id: 1 })
        .limit(PRICE_LIMITS.pageSize + 1)
        .toArray()
      const items = rows.slice(0, PRICE_LIMITS.pageSize).map(view)
      const offers = await priceOfferLabels(db, [
        ...new Set(items.map((row) => row.offerId)),
      ])
      const markets = await marketRecords(db)
        .find(
          { _id: { $in: [...new Set(items.map((row) => row.marketId))] } },
          { projection: { _id: 1, labels: 1 } }
        )
        .toArray()
      const state = await priceState(db).findOne({ _id: "prices" })
      return {
        initialized: Boolean(state),
        pricingCurrency: state?.settings?.currency ?? null,
        items: items.map((row) => ({
          ...row,
          offerLabels:
            offers.find((offer) => offer._id === row.offerId)?.labels ?? {},
          marketLabels:
            markets.find((market) => market._id === row.marketId)?.labels ?? {},
        })),
        next: rows.length > PRICE_LIMITS.pageSize ? items.at(-1)!.id : null,
      }
    },
    async save(id: string | null, revision: number | null, raw: unknown) {
      if (
        id !== null &&
        (!isMarketId(id) || !Number.isSafeInteger(revision) || revision! < 1)
      )
        throw new PriceError("invalid")
      if (!raw || typeof raw !== "object" || Array.isArray(raw))
        throw new PriceError("invalid")
      const data = raw as Record<string, unknown>
      if (
        Object.keys(data).some(
          (key) =>
            !["offerId", "marketId", "currency", "decimal", "enabled"].includes(
              key
            )
        ) ||
        !isMarketId(data.offerId) ||
        (data.marketId !== DEFAULT_PRICE_MARKET &&
          !isMarketId(data.marketId)) ||
        typeof data.enabled !== "boolean"
      )
        throw new PriceError("invalid")
      const input = data as PriceInput
      let money
      try {
        money = parseMoney(input.decimal, input.currency)
      } catch {
        throw new PriceError("invalid")
      }
      const { db, client, userId } = await read([C.pricingWrite])
      try {
        return await client.withSession((session) =>
          session.withTransaction(
            async () => {
              if (
                !(
                  await priceState(db).updateOne(
                    { _id: "prices" },
                    {
                      $inc: { revision: 1 },
                      $set: { revalidationPending: true },
                    },
                    { session }
                  )
                ).matchedCount ||
                !(await marketState(db).findOne(
                  { _id: "markets" },
                  { session }
                ))
              )
                throw new PriceError("notInitialized")
              const current = id
                ? await priceRecords(db).findOne({ _id: id }, { session })
                : null
              if (id && (!current || current.revision !== revision))
                throw new PriceError("conflict")
              if (
                current &&
                (current.offerId !== input.offerId ||
                  current.marketId !== input.marketId ||
                  current.currency !== input.currency)
              )
                throw new PriceError("invalid")
              const store = await priceState(db).findOne(
                { _id: "prices" },
                { session }
              )
              if (
                (store?.settings &&
                  money.currency !== store.settings.currency) ||
                (!store?.settings && input.marketId === DEFAULT_PRICE_MARKET)
              )
                throw new PriceError("invalid")
              if (
                input.marketId !== DEFAULT_PRICE_MARKET &&
                !(
                  await marketRecords(db).updateOne(
                    {
                      _id: input.marketId,
                      ...(!store?.settings
                        ? { displayCurrencies: input.currency }
                        : {}),
                    },
                    { $inc: { referenceRevision: 1 } },
                    { session }
                  )
                ).matchedCount
              )
                throw new PriceError("invalidMarket")
              if (!(await lockPriceOffer(db, input.offerId, session)))
                throw new PriceError("invalidOffer")
              const priceId = id ?? randomUUID(),
                row: PriceRecord = {
                  _id: priceId,
                  offerId: input.offerId,
                  marketId: input.marketId,
                  currency: money.currency,
                  minor: money.minor,
                  scale: money.scale,
                  enabled: input.enabled,
                  revision: (current?.revision ?? 0) + 1,
                  updatedAt: new Date(),
                  updatedBy: userId,
                }
              if (input.marketId !== DEFAULT_PRICE_MARKET)
                await marketPriceReferences(db).updateOne(
                  { _id: priceId },
                  { $setOnInsert: { marketId: input.marketId, priceId } },
                  { upsert: true, session }
                )
              await offerPriceReferences(db).updateOne(
                { _id: priceId },
                { $setOnInsert: { offerId: input.offerId, priceId } },
                { upsert: true, session }
              )
              if (current)
                await priceRecords(db).replaceOne(
                  { _id: priceId, revision: revision! },
                  row,
                  { session }
                )
              else await priceRecords(db).insertOne(row, { session })
              return view(row)
            },
            { readPreference: "primary" }
          )
        )
      } catch (error) {
        if (
          error &&
          typeof error === "object" &&
          "code" in error &&
          error.code === 11000
        )
          throw new PriceError("duplicatePrice")
        throw error
      }
    },
  }
}
export async function completePriceRevalidation(
  db: Awaited<ReturnType<typeof connectDatabase>>["db"],
  invalidate: () => Promise<void>
) {
  const state = await priceState(db).findOne({ _id: "prices" })
  if (!state?.revalidationPending) return true
  try {
    await invalidate()
    return (
      (
        await priceState(db).updateOne(
          { _id: "prices", revision: state.revision },
          { $set: { revalidationPending: false } }
        )
      ).matchedCount === 1
    )
  } catch {
    return false
  }
}
