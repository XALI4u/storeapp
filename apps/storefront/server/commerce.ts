import { displayRate, formatEstimate } from "./display-fx"
import { listPublicMarkets, readPublicMarket } from "@workspace/commerce/markets/public"
import { quoteOffers, readStorePricing } from "@workspace/commerce/pricing/public"
import { MARKET_CACHE_TAG } from "@workspace/commerce/markets"
import { PRICE_CACHE_TAG } from "@workspace/commerce/pricing"
import "server-only"
import { cacheLife, cacheTag } from "next/cache"
import { connectDatabase } from "@workspace/database/server"
import { readPublicCommerce } from "@workspace/commerce/catalog/variants/public"
import { ITEM_CACHE_TAG } from "@workspace/commerce/catalog/items"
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
  withPricing: boolean = false,
  offerMode?: "digital"
) {
  "use cache"
  cacheLife("minutes")
  cacheTag(ITEM_CACHE_TAG, MARKET_CACHE_TAG, PRICE_CACHE_TAG)
  const { db } = await connectDatabase(getStoreDatabaseConfig())
  const commerce = await readPublicCommerce(db, itemId, locale, locales, {
    preloadOffers: true,
    variant,
    variantsAfter,
    offersAfter,
    offerMode,
  })
  if (!commerce || !withPricing) return commerce
  const markets = await listPublicMarkets(db, locale, locales, marketsAfter)
  const selectedMarket = marketId
    ? await readPublicMarket(db, marketId, locale, locales)
    : null
  const settings = await readStorePricing(db)
  const displayCurrency =
    settings?.currency ?? currency ?? selectedMarket?.currency ?? null
  const available = Boolean(
    selectedMarket &&
    displayCurrency &&
    (settings || selectedMarket.displayCurrencies.includes(displayCurrency))
  )
  const quotes = available
    ? await quoteOffers(
        db,
        (commerce.optionOffers ?? commerce.offers).map((offer) => offer.id),
        selectedMarket!.id,
        displayCurrency!,
        locale,
        locales
      )
    : []
  const target =
    settings && currency && selectedMarket?.displayCurrencies.includes(currency)
      ? currency
      : null
  const rate =
    target && settings ? await displayRate(settings.currency, target) : null
  return {
    ...commerce,
    pricing: {
      markets,
      selectedMarket,
      currency: target ?? displayCurrency,
      unavailable: Boolean(marketId && !available),
      quotes: quotes.map((quote) => ({
        offerId: quote.offerId,
        formatted: quote.formatted,
        approximate: formatEstimate(quote.money, target, rate, locale),
        currency: quote.money.currency,
        taxPolicy: quote.taxPolicy,
      })),
    },
  }
}
