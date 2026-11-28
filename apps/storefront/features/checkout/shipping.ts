import "server-only"

import { createHash } from "node:crypto"
import { CartError } from "@workspace/commerce/carts"
import { getDatabase } from "@workspace/database/server"
import { shippingVault, readProviderConnection } from "@workspace/shipping/connections"
import type { ShippingQuote } from "@workspace/shipping"
import { shippingProviders } from "@workspace/shipping/providers"
import { packIdenticalUnits } from "@workspace/shipping/packing"
import {
  createShippingQuoteService,
  type CheckoutShipment,
} from "@workspace/shipping/server"
import {
  readProductParcels,
  readShippingSettings,
  type ShippingAddress,
} from "@workspace/shipping/settings"
import { cartService } from "@/features/cart/server"
import type { sandboxCheckout } from "./sandbox"

type Sandbox = NonNullable<ReturnType<typeof sandboxCheckout>>
type Cart = ReturnType<typeof cartService>
type CartQuote = Awaited<ReturnType<Cart["checkoutQuote"]>>
type Session = Parameters<Cart["checkoutQuote"]>[2]
type Settings = Awaited<ReturnType<typeof readShippingSettings>>

export class CheckoutShippingError extends Error {
  readonly code:
    | "missingParcel"
    | "packing"
    | "shippingUnavailable"
    | "shippingExpired"
    | "shippingCountry"
  constructor(code: CheckoutShippingError["code"]) {
    super(code)
    this.code = code
  }
}

type StoredQuote = {
  _id: string
  id: string
  country: string
  quote: ShippingQuote
}

export type OtoSelection = {
  quoteId: string
  optionId: string
  address: Pick<ShippingAddress, "city" | "street" | "postalCode">
}

function shippingQuotes(config: Sandbox) {
  return getDatabase(config.database).db.collection<StoredQuote>(
    "checkoutShippingQuotes"
  )
}

export async function saveCheckoutShippingQuote(
  config: Sandbox,
  accountId: string,
  quote: Omit<StoredQuote, "_id">
) {
  await shippingQuotes(config).updateOne(
    { _id: accountId },
    { $set: quote },
    { upsert: true }
  )
}

export function readCheckoutShippingQuote(
  config: Sandbox,
  accountId: string,
  id: string
): Promise<StoredQuote | null> {
  return shippingQuotes(config).findOne({ _id: accountId, id })
}

export async function checkoutShipping(
  config: Sandbox,
  accountId: string,
  cart: CartQuote,
  revision: number,
  address: ShippingAddress,
  { settings, revision: settingsRevision }: Settings,
  session?: Session
) {
  const oto = settings?.providers?.oto
  if (!settings?.origin || !oto?.enabled)
    throw new CheckoutShippingError("shippingUnavailable")
  const { db } = getDatabase(config.database)
  const connection = await readProviderConnection(db, shippingVault(process.env), "oto")
  if (!connection) throw new CheckoutShippingError("shippingUnavailable")
  const { refreshToken } = connection

  const accountCountry = settings.origin.country
  if (cart.market.country !== accountCountry)
    throw new CheckoutShippingError("shippingCountry")
  const {
    accountCurrency,
    timeoutMs,
    quoteValiditySeconds,
    volumetricDivisor,
  } = oto
  const reader = shippingProviders.oto.quoteReader({
    refreshToken, accountCountry, accountCurrency, timeoutMs,
  })
  const productIds = [...new Set(cart.lines.map(({ itemId }) => itemId))]
  const measurements = await readProductParcels(db, productIds, session)
  if (measurements.size !== productIds.length)
    throw new CheckoutShippingError("missingParcel")
  const parcel = packIdenticalUnits(cart.lines, measurements, volumetricDivisor)
  if (!parcel) throw new CheckoutShippingError("packing")

  const shipment: CheckoutShipment = {
    accountId,
    cartId: cart.cartId,
    cartRevision: revision,
    marketId: cart.market.id,
    marketCountry: cart.market.country,
    addressRevision: createHash("sha256")
      .update(JSON.stringify(address))
      .digest("hex"),
    shippingSettingsRevision: `${settingsRevision}:${connection.revision}`,
    origin: { city: settings.origin.city, country: accountCountry },
    destination: { city: address.city, country: address.country },
    currency: cart.subtotal.currency,
    parcel,
  }
  return {
    shipment,
    origin: settings.origin,
    service: createShippingQuoteService({
      reader,
      validityMs: quoteValiditySeconds * 1000,
    }),
  }
}
