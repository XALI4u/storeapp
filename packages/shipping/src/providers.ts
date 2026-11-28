import "server-only"

import type { Db } from "mongodb"
import { createSandboxDispatch } from "./dispatch.ts"
import { createOtoSandboxShipments } from "./oto-shipments.ts"
import { createOtoQuoteReader } from "./oto.ts"

// Reuse the provider's short-lived access token until its connection settings change.
function reuseClient<Options extends Record<string, string | number>, Client>(
  create: (options: Options) => Client
) {
  let current: { options: Options; client: Client } | undefined
  return (options: Options) => {
    if (
      !current ||
      Object.keys(options).length !== Object.keys(current.options).length ||
      Object.keys(options).some((key) => options[key] !== current?.options[key])
    )
      current = { options: { ...options }, client: create(options) }
    return current.client
  }
}

type OtoConnection = { refreshToken: string; timeoutMs: number }
const otoShipments = reuseClient((options: OtoConnection) =>
  createOtoSandboxShipments(options)
)

export const shippingProviders = {
  oto: {
    quoteReader: reuseClient(
      (
        options: OtoConnection & {
          accountCountry: string
          accountCurrency: string
        }
      ) => createOtoQuoteReader({ ...options, environment: "sandbox" })
    ),
    dispatch: (db: Db, options: OtoConnection) =>
      createSandboxDispatch(db, otoShipments(options)),
  },
}

export type ShippingProvider = keyof typeof shippingProviders
export type ShipmentDispatch = ReturnType<(typeof shippingProviders)[ShippingProvider]["dispatch"]>

export function isShippingProvider(value: unknown): value is ShippingProvider {
  return typeof value === "string" && Object.hasOwn(shippingProviders, value)
}
