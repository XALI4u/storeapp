import { paymentVault } from "@workspace/payments/provider-connections"
import "server-only"

import { getDatabase } from "@workspace/database/server"
import { checkoutGateways, checkoutReader } from "@workspace/payments/checkout"
import { sandboxCheckout } from "./sandbox"
import { getAuthConfig } from "@/server/auth-config"

export async function hostedGateways(
  config: NonNullable<ReturnType<typeof sandboxCheckout>>,
  country: string,
  structuredAddress: boolean
) {
  const { db } = getDatabase(config.database)
  return checkoutGateways(db, paymentVault(process.env), {
    country,
    currency: config.tax.currency,
    installmentsAllowed:
      structuredAddress && getAuthConfig().origin.startsWith("https://"),
  })
}

export async function hostedReader(provider: string) {
  const config = sandboxCheckout()
  if (!config) return null
  return checkoutReader(
    getDatabase(config.database).db,
    paymentVault(process.env),
    provider
  )
}
