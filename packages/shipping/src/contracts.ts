import { moneyFromMinor, type Money } from "@workspace/money"

export type ShippingRate = {
  provider: string
  optionId: string
  carrier: string
  cost: Money
}

export type ShippingQuoteScope = {
  marketId: string
  currency: string
  // Identifies the validated origin, destination and parcel inputs used for the quote.
  fingerprint: string
}

export type ShippingQuote = {
  scope: ShippingQuoteScope
  expiresAt: Date
  rates: readonly ShippingRate[]
}

export type ShippingQuoteReader<Input> = {
  id: string
  rates: (
    input: Input,
    signal?: AbortSignal
  ) => Promise<readonly ShippingRate[]>
}

export function selectShippingRate(
  quote: ShippingQuote,
  scope: ShippingQuoteScope,
  selection: { provider: string; optionId: string },
  now: Date
) {
  if (
    !Number.isFinite(now.getTime()) ||
    !Number.isFinite(quote.expiresAt.getTime()) ||
    quote.expiresAt <= now ||
    quote.scope.marketId !== scope.marketId ||
    quote.scope.currency !== scope.currency ||
    quote.scope.fingerprint !== scope.fingerprint
  )
    throw new Error("SHIPPING_QUOTE_UNAVAILABLE")

  const matches = quote.rates.filter(
    ({ provider, optionId }) =>
      provider === selection.provider && optionId === selection.optionId
  )
  const rate = matches[0]
  if (matches.length !== 1 || !rate || rate.cost.currency !== scope.currency)
    throw new Error("SHIPPING_RATE_UNAVAILABLE")
  return {
    ...rate,
    cost: moneyFromMinor(rate.cost.minor, rate.cost.currency, rate.cost.scale),
  }
}
