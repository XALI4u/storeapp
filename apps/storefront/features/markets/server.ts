import "server-only"
import { cache } from "react"
import { cacheLife, cacheTag } from "next/cache"
import { cookies, headers } from "next/headers"
import { connectDatabase } from "@workspace/database/server"
import { MARKET_CACHE_TAG } from "@workspace/markets"
import {
  listPublicMarkets,
  readPublicMarket,
  readPublicMarketByCountry,
} from "@workspace/markets/public"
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
export const marketContext = cache(
  async (
    locale: Locale,
    explicitMarket: string | null = null,
    explicitCurrency: string | null = null
  ) => {
    if (explicitMarket) {
      const market = await enabledMarket(locale, explicitMarket, false)
      return { market, currency: explicitCurrency ?? market?.currency ?? null }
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
            : preferred.currency,
      }
    const detected = usesVercelMarketGeolocation()
      ? (await headers()).get(marketCountryHeader)
      : null
    const market = isCountryCode(detected)
      ? await enabledMarket(locale, detected, true)
      : null
    return { market, currency: market?.currency ?? null }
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
