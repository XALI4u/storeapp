import { createMoyasarWebhook } from "@workspace/payments/moyasar"
import { moyasarSandbox, sandboxOrders } from "@/features/checkout/sandbox"

export async function POST(request: Request) {
  const config = await moyasarSandbox().catch(() => undefined)
  if (config === undefined) return new Response(null, { status: 503 })
  if (!config) return new Response(null, { status: 404 })
  return createMoyasarWebhook({
    secret: config.webhookSecret,
    reconcile: (event, signal) =>
      sandboxOrders(config).reconcileCheckoutEvent(config.gateway.reader, event, signal),
    // Moyasar sends the short-lived code to this endpoint for dashboard enrollment.
    verification: (code) => console.info("Moyasar sandbox verification code", code),
  })(request)
}
