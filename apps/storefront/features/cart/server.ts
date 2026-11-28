import "server-only"
import { checkoutSimulationEnabled as simulationEnabled } from "@workspace/commerce/carts/simulation"
import { createCartService } from "@workspace/commerce/carts/server"
import { reviewCart } from "@workspace/commerce/carts/review"
import { CartError } from "@workspace/commerce/carts"
import { connectDatabase } from "@workspace/database/server"
import { listPublicMarkets } from "@workspace/commerce/markets/public"
import { formatMoney } from "@workspace/commerce/money"
import type { CartPresentation } from "@workspace/theme-contract/definition"
import { marketContext, storePricingContext } from "@/features/markets/server"
import { displayRate, formatEstimate } from "@/server/display-fx"
import { getCustomer } from "@/features/auth/server"
import { getStoreDatabaseConfig } from "@/server/store-config"
import { locales, type Locale } from "@/i18n/config"

export function cartService(): ReturnType<typeof createCartService> {
  return createCartService({
    database: getStoreDatabaseConfig(),
    locales,
    authorize: async () => (await getCustomer())?.id ?? null,
  })
}
export async function cartPresentation(
  locale: Locale,
  after: string | null = null,
  marketsAfter: string | null = null
): Promise<CartPresentation> {
  return (await readCartPresentation(locale, after, marketsAfter)).cart
}

export async function readCartPresentation(
  locale: Locale,
  after: string | null = null,
  marketsAfter: string | null = null
) {
  const service = cartService()
  try {
    const cart = await service.get(locale, after)
    const review = await reviewCart(
      service,
      locale,
      after === null ? cart : undefined
    )
    if (review.revision !== cart.revision) throw new CartError("conflict")
    const { db } = await connectDatabase(getStoreDatabaseConfig())
    const markets = await listPublicMarkets(db, locale, locales, marketsAfter)
    const [settings, display] = await Promise.all([
      storePricingContext(),
      marketContext(locale),
    ])
    const target =
      settings && display.market?.id === cart.market?.id
        ? display.currency
        : null
    const rate =
      target && cart.currency ? await displayRate(cart.currency, target) : null
    return {
      subtotal: review.subtotal,
      requiresShipping: review.requiresShipping,
      hasDigital: review.hasDigital,
      cart: {
        ...cart,
        status: "authenticated",
        markets,
        lines: cart.lines.map((line) => ({
          ...line,
          approximate: formatEstimate(line.line, target, rate, locale),
          unit: line.unit ? formatMoney(line.unit, locale) : null,
          line: line.line ? formatMoney(line.line, locale) : null,
        })),
        review: {
          approximate: formatEstimate(review.subtotal, target, rate, locale),
          lineCount: review.lineCount,
          unavailableCount: review.unavailableCount,
          subtotal: review.subtotal
            ? formatMoney(review.subtotal, locale)
            : null,
          purchaseAvailable: false,
        },
      } satisfies CartPresentation,
    }
  } catch (error) {
    if (error instanceof CartError && error.code === "unauthenticated")
      return { cart: { status: "guest" } as const, subtotal: null, requiresShipping: false, hasDigital: false }
    throw error
  }
}

// Simulation is available only in local development, using the configured local database.
export function checkoutSimulationEnabled() {
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL === "1")
    return false
  const { uri } = getStoreDatabaseConfig()
  return simulationEnabled(uri, process.env)
}
