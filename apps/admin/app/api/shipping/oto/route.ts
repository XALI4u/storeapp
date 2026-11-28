import { connectDatabase } from "@workspace/database/server"
import { shippingVault, readProviderConnection } from "@workspace/shipping/connections"
import { shipmentTriggerConfigured, triggerShipment } from "@workspace/commerce-jobs/shipment-runs"
import { recordSandboxShipmentEvent } from "@workspace/shipping/dispatch"
import { createOtoShipmentWebhook } from "@workspace/shipping/oto-webhook"
import { sandboxShipmentEnvironment } from "@/features/orders/shipment-server"
import { getAuthConfig } from "@/server/auth-config"

export async function POST(request: Request) {
  try {
    const config = getAuthConfig().database
    if (!sandboxShipmentEnvironment(config.uri))
      return new Response(null, { status: 404 })
    const database = await connectDatabase(config)
    const connection = await readProviderConnection(database.db, shippingVault(process.env), "oto")
    if (!connection?.webhookSecretKey || !connection.webhookAuthorizationKey)
      return new Response(null, { status: 404 })
    return createOtoShipmentWebhook({
      secretKey: connection.webhookSecretKey,
      authorizationKey: connection.webhookAuthorizationKey,
      record: async (event) => {
        const id = await recordSandboxShipmentEvent(database, event)
        if (id && shipmentTriggerConfigured())
          await triggerShipment({ id, kind: "notify" }, event.id)
      },
    })(request)
  } catch {
    return new Response(null, { status: 503 })
  }
}
