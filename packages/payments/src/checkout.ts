import "server-only"

import type { Db } from "mongodb"
import type { CredentialVault } from "@workspace/database/credential-vault"
import { isAddonGateway, type HostedProvider } from "./gateways.ts"
import type { StartHostedCheckout } from "./hosted-checkout.ts"
import { installmentCheckout, installmentRuntime } from "./installments.ts"
import { readPaymentSettings } from "./settings.ts"
import { stripeOperations } from "./stripe-connection.ts"

type Vault = CredentialVault | null
type CheckoutContext = {
  country: string
  currency: string
  installmentsAllowed: boolean
}

export async function checkoutGateways(
  db: Db,
  vault: Vault,
  context: CheckoutContext
) {
  const { settings } = await readPaymentSettings(db)
  const available: Partial<Record<HostedProvider, StartHostedCheckout>> = {}
  if (!settings?.primary) return available

  const { gateway, methods } = settings.primary
  if (gateway === "stripe" && methods.includes("cards")) {
    const stripe = await stripeOperations(db, vault)
    if (stripe?.supports(context.currency)) available.stripe = stripe.checkout
  }
  if (!context.installmentsAllowed) return available
  const addons = await Promise.all(
    settings.addons.map(
      async (id) =>
        [
          id,
          await installmentCheckout(
            db,
            vault,
            id,
            context.country,
            context.currency
          ),
        ] as const
    )
  )
  for (const [id, start] of addons) if (start) available[id] = start
  return available
}

export async function checkoutReader(db: Db, vault: Vault, provider: string) {
  if (provider === "stripe")
    return (await stripeOperations(db, vault))?.checkoutReader() ?? null
  if (!isAddonGateway(provider)) return null
  return (await installmentRuntime(db, vault, provider))?.reader ?? null
}
