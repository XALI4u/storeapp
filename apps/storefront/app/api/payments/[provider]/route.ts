import { paymentVault } from "@workspace/payments/provider-connections"
import { isAddonGateway } from "@workspace/payments/gateways"
import { checkoutSimulationEnabled } from "@workspace/commerce/carts/simulation"
import { connectDatabase } from "@workspace/database/server"
import { createOrderService } from "@workspace/commerce/orders/server"
import { createSandboxInstallmentWebhook } from "@workspace/payments/installment-webhooks"
import { installmentRuntime } from "@workspace/payments/installments"
import { getStoreDatabaseConfig } from "@/server/store-config"

export async function POST(
  request: Request,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider } = await params
  if (
    !isAddonGateway(provider) ||
    process.env.NODE_ENV !== "development"
  )
    return new Response(null, { status: 404 })
  try {
    const config = getStoreDatabaseConfig()
    if (!checkoutSimulationEnabled(config.uri, process.env))
      return new Response(null, { status: 404 })
    const database = await connectDatabase(config)
    const runtime = await installmentRuntime(database.db, paymentVault(process.env), provider)
    if (!runtime) return new Response(null, { status: 404 })
    const { secret, reader, capture } = runtime
    return createSandboxInstallmentWebhook({
      provider,
      secret,
      reconcile: async (event, signal) => {
        const orders = createOrderService({
          ...database,
          env: process.env,
        })
        if (event.expected === "authorized")
          return capture
            ? orders.reconcileSandboxAuthorization(capture, event, signal)
            : true
        return orders.reconcileCheckoutEvent(
          reader,
          { ...event, expected: event.expected },
          signal
        )
      },
    })(request)
  } catch {
    return new Response(null, { status: 503 })
  }
}
