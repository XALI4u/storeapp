import type { MarketSelection } from "./definition/index.ts"

type Market = NonNullable<MarketSelection["market"]>

export function mergeMarketChoices(
  choices: readonly Market[],
  incoming: readonly Market[]
) {
  return Array.from(
    new Map(
      [...choices, ...incoming].map((market) => [market.id, market])
    ).values()
  )
}

export function marketCurrencies(
  market: Market | null | undefined,
  baseCurrency: MarketSelection["baseCurrency"]
) {
  if (!market) return []
  return Array.from(
    new Set(
      baseCurrency
        ? [baseCurrency, ...market.displayCurrencies]
        : market.displayCurrencies
    )
  )
}

export function marketPreferenceLocation(
  href: string,
  keys: readonly string[]
) {
  const url = new URL(href)
  if (!keys.some((key) => url.searchParams.has(key))) return href
  for (const key of keys) url.searchParams.delete(key)
  return url.href
}
