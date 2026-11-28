import "server-only"
import { cache } from "react"
import { cacheLife, cacheTag } from "next/cache"
import { cookies, headers } from "next/headers"
import { connectDatabase } from "@workspace/database/server"
import { PRICE_CACHE_TAG } from "@workspace/commerce/pricing"
import { readStorePricing } from "@workspace/commerce/pricing/public"
import { MARKET_CACHE_TAG } from "@workspace/commerce/markets"
import {
  listPublicMarkets,
  readPublicMarket,
  readPublicMarketByCountry,
} from "@workspace/commerce/markets/public"
import {
  getStoreDatabaseConfig,
  usesVercelMarketGeolocation,
  secureStorefrontCookies,
} from "@/server/store-config"
import { locales, type Locale } from "@/i18n/config"
import {
  isCountryCode,
  marketCountryHeader,
  marketPreferenceCookie,
} from "./protocol"

export async function marketPage(locale: Locale, after: string | null = null) {
  "use cache"
  cacheLife("minutes")
  cacheTag(MARKET_CACHE_TAG)
  const { db } = await connectDatabase(getStoreDatabaseConfig())
  return listPublicMarkets(db, locale, locales, after)
}
export async function enabledMarket(
  locale: Locale,
  key: string,
  byCountry: boolean
) {
  "use cache"
  cacheLife("minutes")
  cacheTag(MARKET_CACHE_TAG)
  const { db } = await connectDatabase(getStoreDatabaseConfig())
  return byCountry
    ? readPublicMarketByCountry(db, key, locale, locales)
    : readPublicMarket(db, key, locale, locales)
}
export async function storePricingContext() {
  "use cache"
  cacheLife("minutes")
  cacheTag(PRICE_CACHE_TAG)
  const { db } = await connectDatabase(getStoreDatabaseConfig())
  return readStorePricing(db)
}
export const marketContext = cache(
  async (
    locale: Locale,
    explicitMarket: string | null = null,
    explicitCurrency: string | null = null
  ) => {
    const settings = await storePricingContext()
    if (explicitMarket) {
      const market = await enabledMarket(locale, explicitMarket, false)
      return {
        market,
        currency:
          explicitCurrency &&
          market?.displayCurrencies.includes(explicitCurrency)
            ? explicitCurrency
            : (settings?.currency ?? market?.currency ?? null),
      }
    }
    const stored = (await cookies()).get(marketPreferenceCookie)?.value ?? ""
    const [country, currency] = stored.split(":")
    const preferred = isCountryCode(country)
      ? await enabledMarket(locale, country, true)
      : null
    if (preferred)
      return {
        market: preferred,
        currency:
          currency && preferred.displayCurrencies.includes(currency)
            ? currency
            : (settings?.currency ?? preferred.currency),
      }
    const detected = usesVercelMarketGeolocation()
      ? (await headers()).get(marketCountryHeader)
      : null
    const detectedMarket = isCountryCode(detected)
      ? await enabledMarket(locale, detected, true)
      : null
    const market =
      detectedMarket ??
      (!isCountryCode(detected) && settings
        ? await enabledMarket(locale, settings.country, true)
        : null)
    return {
      market,
      currency: market ? (settings?.currency ?? market.currency) : null,
    }
  }
)

export async function rememberMarket(country: string, currency: string) {
  const jar = await cookies()
  jar.set(marketPreferenceCookie, `${country}:${currency}`, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: secureStorefrontCookies(),
  })
}
