import { listPublicMarkets, readPublicMarket } from "@workspace/markets/public"
import { quoteOffers } from "@workspace/pricing/public"
import { MARKET_CACHE_TAG } from "@workspace/markets"
import { PRICE_CACHE_TAG } from "@workspace/pricing"
import "server-only"
import { cacheLife, cacheTag } from "next/cache"
import { connectDatabase } from "@workspace/database/server"
import { readPublicCommerce } from "@workspace/catalog/variants/public"
import { ITEM_CACHE_TAG } from "@workspace/catalog/items"
import { getStoreDatabaseConfig } from "./store-config"
import { locales, type Locale } from "@/i18n/config"
export async function getPublicCommerce(
  locale: Locale,
  itemId: string,
  variant: string | null,
  variantsAfter: string | null,
  offersAfter: string | null,
  marketId: string | null = null,
  currency: string | null = null,
  marketsAfter: string | null = null,
  withPricing: boolean = false
) {
  "use cache"
  cacheLife("minutes")
  cacheTag(ITEM_CACHE_TAG, MARKET_CACHE_TAG, PRICE_CACHE_TAG)
  const { db } = await connectDatabase(getStoreDatabaseConfig())
  const commerce = await readPublicCommerce(db, itemId, locale, locales, {
    variant,
    variantsAfter,
    offersAfter,
  })
  if (!commerce || !withPricing) return commerce
  const markets = await listPublicMarkets(db, locale, locales, marketsAfter)
  const selectedMarket = marketId
    ? await readPublicMarket(db, marketId, locale, locales)
    : null
  const displayCurrency = currency ?? selectedMarket?.currency ?? null
  const available = Boolean(
    selectedMarket &&
    displayCurrency &&
    selectedMarket.displayCurrencies.includes(displayCurrency)
  )
  const quotes = available
    ? await quoteOffers(
        db,
        commerce.offers.map((offer) => offer.id),
        selectedMarket!.id,
        displayCurrency!,
        locale,
        locales
      )
    : []
  return {
    ...commerce,
    pricing: {
      markets,
      selectedMarket,
      currency: displayCurrency,
      unavailable: Boolean(marketId && !available),
      quotes: quotes.map((quote) => ({
        offerId: quote.offerId,
        formatted: quote.formatted,
        currency: quote.money.currency,
        taxPolicy: quote.taxPolicy,
      })),
    },
  }
}
