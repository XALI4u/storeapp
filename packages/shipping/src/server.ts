import "server-only"

import { createHash } from "node:crypto"
import { moneyFromMinor } from "@workspace/commerce/money"
import {
  selectShippingRate,
  validateShippingRateInput,
  type ShippingQuote,
  type ShippingQuoteReader,
  type ShippingRateInput,
  type ShippingRateSelection,
} from "./contracts.ts"

// All fields are resolved by the server from the owned cart and current settings.
export type CheckoutShipment = ShippingRateInput & {
  accountId: string
  cartId: string
  cartRevision: number
  marketId: string
  marketCountry: string
  addressRevision: string
  shippingSettingsRevision: string
}

function shipmentScope(shipment: CheckoutShipment, provider: string) {
  const { origin, destination, parcel, marketId, currency } = shipment
  validateShippingRateInput(shipment)
  if (
    !marketId.trim() ||
    !shipment.accountId.trim() ||
    !shipment.cartId.trim() ||
    !shipment.addressRevision.trim() ||
    !shipment.shippingSettingsRevision.trim() ||
    !Number.isSafeInteger(shipment.cartRevision) ||
    shipment.cartRevision < 0 ||
    destination.country !== shipment.marketCountry
  )
    throw new Error("INVALID_SHIPPING_CONTEXT")

  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify([
        provider,
        shipment.accountId,
        shipment.cartId,
        shipment.cartRevision,
        shipment.addressRevision,
        shipment.shippingSettingsRevision,
        origin.country,
        origin.city,
        destination.country,
        destination.city,
        parcel.actualWeightGrams,
        parcel.volumetricWeightGrams,
        parcel.lengthMm,
        parcel.widthMm,
        parcel.heightMm,
        parcel.count,
      ])
    )
    .digest("hex")
  return { marketId, currency, fingerprint }
}

export function createShippingQuoteService({
  reader,
  validityMs,
  now = Date.now,
}: {
  reader: ShippingQuoteReader
  validityMs: number
  now?: () => number
}) {
  if (!reader.id.trim() || !Number.isSafeInteger(validityMs) || validityMs <= 0)
    throw new Error("INVALID_SHIPPING_QUOTE_CONFIG")

  return {
    async quote(
      shipment: CheckoutShipment,
      signal?: AbortSignal
    ): Promise<ShippingQuote> {
      const scope = shipmentScope(shipment, reader.id)
      const { origin, destination, currency, parcel } = shipment
      const rates = await reader.rates(
        { origin, destination, currency, parcel },
        signal
      )
      const options = new Set<string>()
      const expiresAt = new Date(now() + validityMs)
      if (!Number.isFinite(expiresAt.getTime()))
        throw new Error("INVALID_SHIPPING_QUOTE_CONFIG")

      return {
        scope,
        expiresAt,
        rates: rates.map(
          ({ provider, optionId, carrier, serviceName, cost }) => {
            if (
              provider !== reader.id ||
              !optionId.trim() ||
              !carrier.trim() ||
              options.has(optionId) ||
              cost.currency !== currency
            )
              throw new Error("INVALID_SHIPPING_RATE")
            options.add(optionId)
            return {
              provider,
              optionId,
              carrier,
              ...(serviceName && { serviceName }),
              cost: moneyFromMinor(cost.minor, currency, cost.scale),
            }
          }
        ),
      }
    },
    // The quote is loaded from trusted storage, never accepted from the browser.
    select(
      quote: ShippingQuote,
      shipment: CheckoutShipment,
      selection: ShippingRateSelection
    ) {
      return selectShippingRate(
        quote,
        shipmentScope(shipment, reader.id),
        selection,
        new Date(now())
      )
    },
  }
}
