import type { ShippingLocation, ShippingParcel } from "@workspace/commerce/orders/delivery"
export type { ShippingAddress, ShippingLocation, ShippingParcel } from "@workspace/commerce/orders/delivery"
import { currencyScale, moneyFromMinor, type Money } from "@workspace/commerce/money"

export type ShippingRate = {
  provider: string
  optionId: string
  carrier: string
  serviceName?: string
  cost: Money
}

export type ShippingRateInput = {
  origin: ShippingLocation
  destination: ShippingLocation
  currency: string
  parcel: ShippingParcel
}

export function validateShippingRateInput({
  origin,
  destination,
  currency,
  parcel,
}: ShippingRateInput) {
  currencyScale(currency)
  if (
    !/^[A-Z]{2}$/.test(origin.country) ||
    !/^[A-Z]{2}$/.test(destination.country) ||
    !origin.city.trim() ||
    !destination.city.trim() ||
    ![
      parcel.actualWeightGrams,
      parcel.volumetricWeightGrams,
      parcel.lengthMm,
      parcel.widthMm,
      parcel.heightMm,
      parcel.count,
    ].every((value) => Number.isSafeInteger(value) && value > 0)
  )
    throw new Error("INVALID_SHIPPING_RATE_INPUT")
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

export type ShippingQuoteReader<Input = ShippingRateInput> = {
  id: string
  rates: (
    input: Input,
    signal?: AbortSignal
  ) => Promise<readonly ShippingRate[]>
}

export type ShippingRateSelection = Pick<ShippingRate, "provider" | "optionId">

export function selectShippingRate(
  quote: ShippingQuote,
  scope: ShippingQuoteScope,
  selection: ShippingRateSelection,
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
