import { checkoutSimulationEnabled } from "@workspace/commerce/carts/simulation"
import { getDatabase } from "@workspace/database/server"
import { changeSubscriptionRenewal } from "@workspace/commerce/orders/subscriptions"
import { authorizePaymentAdmin } from "@workspace/payments/payment-admin"
import { ProviderConnectionError } from "@workspace/database/connections"
import { paymentVault, isConnectedProvider, saveProviderConnection } from "@workspace/payments/provider-connections"
import {
  saveStripeConnection,
  StripeConnectionError,
  stripeOperations,
} from "@workspace/payments/stripe-connection"
import { getStoreDatabaseConfig } from "@/server/store-config"

export async function POST(request: Request) {
  const response = (status: number) => new Response(null, { status })
  const result = (value: string) =>
    Response.json(value, { headers: { "cache-control": "no-store" } })
  const config = getStoreDatabaseConfig()
  if (
    !process.env.PAYMENT_ADMIN_PUBLIC_KEY ||
    !checkoutSimulationEnabled(config.uri, process.env)
  )
    return response(404)
  try {
    const { db } = getDatabase(config)
    const command = await authorizePaymentAdmin(db, request, process.env)
    if (!command || typeof command !== "object") return response(401)
    const input = command as Record<string, unknown>
    if (
      typeof input.actor !== "string" ||
      !input.actor.trim() ||
      input.actor.length > 256
    )
      return result("invalid")
    const vault = paymentVault(process.env)
    if (!vault) return result("unavailable")
    if (input.operation === "configure-provider") {
      if (!isConnectedProvider(input.provider))
        return result("invalid")
      await saveProviderConnection(db, vault, input.provider, input.revision, input.fields, input.actor)
      return result("saved")
    }
    if (input.operation === "configure-stripe") {
      await saveStripeConnection(
        db,
        vault,
        {
          revision: input.revision,
          secretKey: input.secretKey,
          webhookSecret: input.webhookSecret,
          currencies: input.currencies,
          apiVersion: input.apiVersion,
        },
        input.actor
      )
      return result("saved")
    }
    if (
      input.operation !== "manage-stripe" ||
      typeof input.id !== "string" ||
      (input.change !== "pause" &&
        input.change !== "resume" &&
        input.change !== "cancel")
    )
      return result("invalid")
    const stripe = await stripeOperations(db, vault)
    if (!stripe) return result("unavailable")
    const changed = await changeSubscriptionRenewal(
      db,
      { id: input.id, change: input.change },
      stripe.manage
    )
    return result(changed ? "saved" : "unavailable")
  } catch (error) {
    if (error instanceof StripeConnectionError || error instanceof ProviderConnectionError)
      return result(error.code)
    return response(503)
  }
}
