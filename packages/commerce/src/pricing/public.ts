import "server-only"
import type { Db, ClientSession } from "mongodb"
import { formatMoney, validateMoney } from "@workspace/commerce/money"
import { readPublicMarket } from "@workspace/commerce/markets/public"
import { isMarketId } from "@workspace/commerce/markets/server"
import { publicPriceOfferIds } from "@workspace/commerce/catalog/offers/references"
import { DEFAULT_PRICE_MARKET, PRICE_LIMITS, PriceError } from "./contracts.ts"
import { priceRecords, priceState } from "./records.ts"
export async function readStorePricing(db: Db, session?: ClientSession) {
  const state = await priceState(db).findOne(
    { _id: "prices" },
    { session, projection: { settings: 1 } }
  )
  return state?.settings ?? null
}

export async function quoteOffers(
  db: Db,
  offerIds: readonly string[],
  marketId: string,
  currency: string,
  locale: string,
  locales: readonly string[],
  session?: ClientSession
) {
  if (
    offerIds.length > PRICE_LIMITS.batchSize ||
    offerIds.some((id) => !isMarketId(id))
  )
    throw new PriceError("invalid")
  const market = await readPublicMarket(db, marketId, locale, locales, session)
  if (!market) return []
  const settings = await readStorePricing(db, session)
  if (!settings && !market.displayCurrencies.includes(currency)) return []
  const eligible = await publicPriceOfferIds(db, offerIds, locale, session)
  const rows = await priceRecords(db)
    .find(
      {
        offerId: { $in: eligible },
        marketId: settings
          ? { $in: [marketId, DEFAULT_PRICE_MARKET] }
          : marketId,
        currency: settings?.currency ?? currency,
        enabled: true,
      },
      { session }
    )
    .toArray()
  const countryPrices = new Set(
    rows.filter((row) => row.marketId === marketId).map((row) => row.offerId)
  )
  return rows
    .filter(
      (row) => row.marketId === marketId || !countryPrices.has(row.offerId)
    )
    .map((row) => {
      const money = validateMoney(row)
      return {
        offerId: row.offerId,
        money,
        formatted: formatMoney(money, locale),
        taxPolicy: market.taxPolicy,
      }
    })
}
