import { paymentVault } from "@workspace/payments/provider-connections"
import { addonGateways } from "@workspace/payments/gateways"
import { checkoutSimulationEnabled } from "@workspace/commerce/carts/simulation"
import { getDatabase } from "@workspace/database/server"
import { createOrderService } from "@workspace/commerce/orders/server"
import { reconcileSandboxStripeSubscriptions } from "@workspace/commerce/orders/subscriptions"
import {
  authorizePaymentJobs,
  paymentServiceRequestTimeoutMs,
} from "@workspace/payments/payment-admin"
import { stripeSessionId } from "@workspace/payments/hosted-checkout"
import { stripeForStore } from "@/features/checkout/stripe"
import { installmentRuntime } from "@workspace/payments/installments"
import { moyasarSandbox } from "@/features/checkout/sandbox"
import { getStoreDatabaseConfig } from "@/server/store-config"

function positive(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
}

export async function POST(request: Request) {
  const reply = (status: number) => new Response(null, { status })
  if (!process.env.PAYMENT_JOBS_PUBLIC_KEY) return reply(404)
  try {
    const config = getStoreDatabaseConfig()
    if (!checkoutSimulationEnabled(config.uri, process.env)) return reply(404)
    const database = getDatabase(config)
    const { db } = database
    const command = await authorizePaymentJobs(db, request, process.env)
    if (!command || typeof command !== "object") return reply(401)
    const {
      limit,
      lookbackMinutes,
      timeoutMs,
      database: expected,
    } = command as Record<string, unknown>
    if (
      !positive(limit) ||
      !positive(lookbackMinutes) ||
      !positive(timeoutMs) ||
      timeoutMs > paymentServiceRequestTimeoutMs ||
      expected !== db.databaseName
    )
      return reply(400)
    const since = new Date(Date.now() - lookbackMinutes * 60_000)
    if (!Number.isFinite(+since)) return reply(400)
    const vault = paymentVault(process.env)
    const [stripe, moyasar, addons] = await Promise.all([
      stripeForStore(), moyasarSandbox(), Promise.all(addonGateways.map((id) => installmentRuntime(db, vault, id))),
    ])
    const orders = createOrderService({ ...database, env: process.env })
    const batch = { limit, since, signal: AbortSignal.timeout(timeoutMs) }
    const checks = [moyasar?.gateway.reader, ...addons.map((addon) => addon?.reader)].flatMap(
      (reader) => reader ? [orders.reconcileSandboxPayments(reader, batch)] : []
    )
    if (stripe) {
      const session = stripe.checkoutReader()
      const intent = stripe.intentReader()
      checks.push(orders.reconcileSandboxPayments({
        id: "stripe",
        read: (reference, signal) => (stripeSessionId.test(reference) ? session : intent).read(reference, signal),
      }, batch))
    }
    const results = await Promise.allSettled([
      ...checks, ...(stripe ? [reconcileSandboxStripeSubscriptions(db, stripe, batch)] : []),
    ])
    return Response.json(
      { failed: results.reduce((count, result) => count + (result.status === "fulfilled" ? result.value.failed : 1), 0) },
      { headers: { "cache-control": "no-store" } }
    )
  } catch {
    return reply(503)
  }
}
