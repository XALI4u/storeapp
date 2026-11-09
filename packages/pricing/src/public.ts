import "server-only"
import type { Db, ClientSession } from "mongodb"
import { formatMoney, moneyFromMinor } from "@workspace/money"
import { readPublicMarket } from "@workspace/markets/public"
import { isMarketId } from "@workspace/markets/server"
import { publicPriceOfferIds } from "@workspace/catalog/offers/references"
import { PRICE_LIMITS, PriceError } from "./contracts.ts"
import { priceRecords } from "./records.ts"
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
  if (!market || !market.displayCurrencies.includes(currency)) return []
  const eligible = await publicPriceOfferIds(db, offerIds, locale, session)
  const rows = await priceRecords(db)
    .find(
      { offerId: { $in: eligible }, marketId, currency, enabled: true },
      { session }
    )
    .toArray()
  return rows.map((row) => {
    const money = moneyFromMinor(row.minor, row.currency, row.scale)
    return {
      offerId: row.offerId,
      money,
      formatted: formatMoney(money, locale),
      taxPolicy: market.taxPolicy,
    }
  })
}
