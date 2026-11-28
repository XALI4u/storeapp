import "server-only"
import { randomUUID } from "node:crypto"
import type { DatabaseConfig } from "@workspace/database/config"
import { connectDatabase } from "@workspace/database/server"
import { CAPABILITIES as C, type Capability } from "@workspace/auth/access"
import {
  INSTALLATION_COLLECTION,
  INSTALLATION_KEY,
} from "@workspace/database/store-contract"
import { currencyScale } from "@workspace/commerce/money"
import { REGION_CODES } from "./region-data.ts"
import {
  MARKET_LIMITS,
  TAX_POLICIES,
  MarketError,
  type MarketInput,
  type MarketView,
} from "./contracts.ts"
import {
  marketRecords,
  marketPriceReferences,
  marketState,
  type MarketRecord,
} from "./records.ts"
export const isMarketId = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
    value
  )
const view = (row: MarketRecord): MarketView => ({
  id: row._id,
  revision: row.revision,
  country: row.country,
  currency: row.currency,
  displayCurrencies: row.displayCurrencies,
  taxPolicy: row.taxPolicy,
  enabled: row.enabled,
  labels: row.labels,
})
function record(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new MarketError("invalid")
  return raw as Record<string, unknown>
}
export function validateMarket(
  raw: unknown,
  locales: readonly string[],
  defaultLocale: string
): MarketInput {
  const data = record(raw)
  if (
    Object.keys(data).some(
      (key) =>
        ![
          "country",
          "currency",
          "displayCurrencies",
          "taxPolicy",
          "enabled",
          "labels",
        ].includes(key)
    ) ||
    typeof data.country !== "string" ||
    !REGION_CODES.includes(data.country) ||
    typeof data.enabled !== "boolean" ||
    !TAX_POLICIES.includes(data.taxPolicy as MarketInput["taxPolicy"]) ||
    !Array.isArray(data.displayCurrencies)
  )
    throw new MarketError("invalid")
  try {
    currencyScale(data.currency)
    for (const value of data.displayCurrencies) currencyScale(value)
  } catch {
    throw new MarketError("invalid")
  }
  if (
    !data.displayCurrencies.includes(data.currency) ||
    new Set(data.displayCurrencies).size !== data.displayCurrencies.length
  )
    throw new MarketError("invalid")
  const labels: Record<string, string> = {}
  for (const [locale, value] of Object.entries(record(data.labels))) {
    if (
      !locales.includes(locale) ||
      typeof value !== "string" ||
      !value.trim() ||
      value.length > MARKET_LIMITS.name ||
      /[\u0000-\u001f\u007f]/.test(value)
    )
      throw new MarketError("invalid")
    labels[locale] = value.trim().normalize("NFC")
  }
  if (!Object.hasOwn(labels, defaultLocale)) throw new MarketError("invalid")
  return {
    country: data.country,
    currency: data.currency as string,
    displayCurrencies: data.displayCurrencies,
    taxPolicy: data.taxPolicy as MarketInput["taxPolicy"],
    enabled: data.enabled,
    labels,
  }
}
export function createMarketService(config: {
  database: DatabaseConfig
  locales: readonly string[]
  authorize: (required: readonly Capability[]) => Promise<string>
}) {
  async function read(required: readonly Capability[]) {
    const userId = await config.authorize(required)
    return { ...(await connectDatabase(config.database)), userId }
  }
  return {
    async get(id: string) {
      if (!isMarketId(id)) throw new MarketError("invalid")
      const { db } = await read([C.marketsRead])
      const row = await marketRecords(db).findOne({ _id: id })
      return row ? view(row) : null
    },
    async list(after: string | null = null) {
      if (after !== null && !isMarketId(after)) throw new MarketError("invalid")
      const { db } = await read([C.marketsRead])
      const rows = await marketRecords(db)
        .find(after ? { _id: { $gt: after } } : {})
        .sort({ _id: 1 })
        .limit(MARKET_LIMITS.pageSize + 1)
        .toArray()
      const page = rows.slice(0, MARKET_LIMITS.pageSize).map(view)
      return {
        initialized: Boolean(await marketState(db).findOne({ _id: "markets" })),
        items: page,
        next: rows.length > MARKET_LIMITS.pageSize ? page.at(-1)!.id : null,
      }
    },
    async save(id: string | null, revision: number | null, raw: unknown) {
      if (
        id !== null &&
        (!isMarketId(id) || !Number.isSafeInteger(revision) || revision! < 1)
      )
        throw new MarketError("invalid")
      const { db, client, userId } = await read([C.marketsWrite])
      const installation = await db
        .collection(INSTALLATION_COLLECTION)
        .findOne(
          { key: INSTALLATION_KEY, status: "complete" },
          { projection: { defaultLocale: 1 } }
        )
      if (!installation || !config.locales.includes(installation.defaultLocale))
        throw new MarketError("invalid")
      const input = validateMarket(
        raw,
        config.locales,
        installation.defaultLocale
      )
      try {
        return await client.withSession((session) =>
          session.withTransaction(
            async () => {
              if (
                !(
                  await marketState(db).updateOne(
                    { _id: "markets" },
                    {
                      $inc: { revision: 1 },
                      $set: { revalidationPending: true },
                    },
                    { session }
                  )
                ).matchedCount
              )
                throw new MarketError("notInitialized")
              const current = id
                ? await marketRecords(db).findOne({ _id: id }, { session })
                : null
              if (id && (!current || current.revision !== revision))
                throw new MarketError("conflict")
              if (
                current &&
                (current.currency !== input.currency ||
                  current.taxPolicy !== input.taxPolicy ||
                  current.country !== input.country) &&
                (await marketPriceReferences(db).findOne(
                  { marketId: id! },
                  { session, projection: { _id: 1 } }
                ))
              )
                throw new MarketError("inUse")
              const row: MarketRecord = {
                ...input,
                _id: id ?? randomUUID(),
                revision: (current?.revision ?? 0) + 1,
                referenceRevision: current?.referenceRevision ?? 0,
                updatedAt: new Date(),
                updatedBy: userId,
              }
              if (current)
                await marketRecords(db).replaceOne(
                  { _id: row._id, revision: revision! },
                  row,
                  { session }
                )
              else await marketRecords(db).insertOne(row, { session })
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
          throw new MarketError("duplicateCountry")
        throw error
      }
    },
  }
}
export async function completeMarketRevalidation(
  db: Awaited<ReturnType<typeof connectDatabase>>["db"],
  invalidate: () => Promise<void>
) {
  const state = await marketState(db).findOne({ _id: "markets" })
  if (!state?.revalidationPending) return true
  try {
    await invalidate()
    return (
      (
        await marketState(db).updateOne(
          { _id: "markets", revision: state.revision },
          { $set: { revalidationPending: false } }
        )
      ).matchedCount === 1
    )
  } catch {
    return false
  }
}
