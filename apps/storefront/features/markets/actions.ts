"use server"

import { getCustomer } from "@/features/auth/server"
import { cartService } from "@/features/cart/server"
import { hasLocale } from "@workspace/i18n"
import { locales } from "@/i18n/config"
import { connectDatabase } from "@workspace/database/server"
import { readPublicMarketByCountry } from "@workspace/commerce/markets/public"
import { getStoreDatabaseConfig } from "@/server/store-config"
import { readStorePricing } from "@workspace/commerce/pricing/public"
import { marketPage, rememberMarket } from "./server"
import { isCountryCode } from "./protocol"

export async function saveMarketPreference(
  locale: string,
  country: string,
  currency: string
) {
  if (
    !hasLocale(locales, locale) ||
    !isCountryCode(country) ||
    typeof currency !== "string"
  )
    return false
  const { db } = await connectDatabase(getStoreDatabaseConfig())
  const market = await readPublicMarketByCountry(db, country, locale, locales)
  const settings = await readStorePricing(db)
  if (
    !market ||
    (currency !== settings?.currency &&
      !market.displayCurrencies.includes(currency))
  )
    return false
  if (await getCustomer()) {
    const cart = cartService()
    const current = await cart.get(locale)
    if (current.market || current.lines.length) {
      if (
        current.market?.id !== market.id ||
        (!settings && current.currency !== currency)
      )
        await cart.changeMarket(locale, current.revision, market.id, currency)
    }
  }
  await rememberMarket(market.country, currency)
  return true
}
export async function browseMarketPreferences(locale: string, after: string) {
  if (!hasLocale(locales, locale)) return null
  try {
    return await marketPage(locale, after)
  } catch {
    return null
  }
}
