import "server-only"
import type { Db, ClientSession } from "mongodb"
import { marketRecords, type MarketRecord } from "./records.ts"
import { isMarketId } from "./server.ts"
import { MARKET_LIMITS, MarketError, type PublicMarket } from "./contracts.ts"
const view = (row: MarketRecord, locale: string): PublicMarket => ({
  id: row._id,
  country: row.country,
  currency: row.currency,
  displayCurrencies: row.displayCurrencies,
  taxPolicy: row.taxPolicy,
  name: row.labels[locale]!,
})
export async function listPublicMarkets(
  db: Db,
  locale: string,
  locales: readonly string[],
  after: string | null = null
) {
  if (!locales.includes(locale) || (after !== null && !isMarketId(after)))
    throw new MarketError("invalid")
  const rows = await marketRecords(db)
    .find({
      enabled: true,
      [`labels.${locale}`]: { $type: "string" },
      ...(after ? { _id: { $gt: after } } : {}),
    })
    .sort({ _id: 1 })
    .limit(MARKET_LIMITS.pageSize + 1)
    .toArray()
  const items = rows
    .slice(0, MARKET_LIMITS.pageSize)
    .map((row) => view(row, locale))
  return {
    items,
    next: rows.length > MARKET_LIMITS.pageSize ? items.at(-1)!.id : null,
  }
}
export async function readPublicMarket(
  db: Db,
  id: string,
  locale: string,
  locales: readonly string[],
  session?: ClientSession
) {
  if (!isMarketId(id) || !locales.includes(locale))
    throw new MarketError("invalid")
  const row = await marketRecords(db).findOne(
    {
      _id: id,
      enabled: true,
      [`labels.${locale}`]: { $type: "string" },
    },
    { session }
  )
  return row ? view(row, locale) : null
}

export async function readPublicMarketByCountry(
  db: Db,
  country: string,
  locale: string,
  locales: readonly string[]
) {
  if (!locales.includes(locale) || !/^[A-Z]{2}$/.test(country))
    throw new MarketError("invalid")
  const row = await marketRecords(db).findOne({
    country,
    enabled: true,
    [`labels.${locale}`]: { $type: "string" },
  })
  return row ? view(row, locale) : null
}
