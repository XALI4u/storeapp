import { isShippingProvider, shippingProviders } from "@workspace/shipping/providers"
import { AbortTaskRunError, metadata, task } from "@trigger.dev/sdk"
import { readMerchantOrder } from "@workspace/commerce/orders/server"
import { shippingVault, readProviderConnection } from "@workspace/shipping/connections"
import {
  dispatchQueuedSandboxShipments,
  readSandboxShipmentProgress,
} from "@workspace/shipping/dispatch"
import { readShippingSettings } from "@workspace/shipping/settings"
import { sandboxDatabase } from "../src/config.ts"
import { shipmentChanged, shipmentTaskId, type ShipmentCommand } from "../src/shipment-runs.ts"

function progressVersion(progress: Awaited<ReturnType<typeof readSandboxShipmentProgress>>) {
  if (!progress.shipment) return progress.request
  const { checkedAt: _, maintenanceCheckedAt: __, ...state } = progress.shipment
  return JSON.stringify([progress.request, state])
}

export const processShipment = task({
  id: shipmentTaskId,
  concurrency: { perKey: 1 },
  run: async (command: ShipmentCommand, { ctx, signal }) => {
    if (ctx.environment.type !== "DEVELOPMENT")
      throw new AbortTaskRunError("COMMERCE_JOBS_REQUIRE_DEVELOPMENT")
    if (!command || !/^[a-f0-9]{64}$/.test(command.id) ||
      !["request", "sync", "cancel", "notify"].includes(command.kind) ||
      (command.kind === "request" && !/^[a-f0-9-]{36}$/.test(command.revision)))
      throw new AbortTaskRunError("INVALID_SHIPMENT_COMMAND")
    const { id } = command
    const { db } = await sandboxDatabase()
    const [{ settings }, row] = await Promise.all([
      readShippingSettings(db),
      readMerchantOrder(db, id),
    ])
    const shipping = row?.snapshot.shipping
    if (row?.status !== "paid" || row.snapshot.adjustments !== "sandbox" ||
      !row.paymentReference || !shipping || !isShippingProvider(shipping.provider) ||
      !shipping.address || !shipping.origin || !shipping.parcel)
      throw new AbortTaskRunError("INVALID_SHIPMENT_ORDER")
    const options = settings?.providers?.[shipping.provider]
    if (!options) throw new AbortTaskRunError("SHIPPING_PROVIDER_NOT_CONFIGURED")
    const connection = await readProviderConnection(db, shippingVault(process.env), shipping.provider)
    if (!connection) throw new AbortTaskRunError("SHIPPING_PROVIDER_NOT_CONFIGURED")
    if (command.kind === "notify") {
      metadata.set(shipmentChanged, Date.now())
      await metadata.flush()
      return
    }
    const dispatch = shippingProviders[shipping.provider].dispatch(db, { refreshToken: connection.refreshToken, timeoutMs: options.timeoutMs })
    const before = progressVersion(await readSandboxShipmentProgress(db, id))
    try {
      if (command.kind === "request") {
        if (!options.enabled) throw new AbortTaskRunError("OTO_SANDBOX_DISABLED")
        const order = {
          reference: row.paymentReference,
          address: shipping.address,
          origin: shipping.origin,
          parcel: shipping.parcel,
          total: row.snapshot.total,
          shipping: shipping.amount,
          lines: row.snapshot.lines,
        }
        const result = await dispatchQueuedSandboxShipments(
          db, dispatch, async () => ({ order, optionId: shipping.optionId }),
          1, signal, { id, revision: command.revision }
        )
        if (result.failed) throw new Error("OTO_SANDBOX_REQUEST_UNCONFIRMED")
      } else if (command.kind === "cancel") await dispatch.cancel(id)
      else if (command.maintenance) await dispatch.syncForMaintenance(id)
      else await dispatch.sync(id)
    } finally {
      const after = progressVersion(await readSandboxShipmentProgress(db, id))
      if (after !== before || (command.kind === "sync" && !command.maintenance)) {
        metadata.set(shipmentChanged, Date.now())
        await metadata.flush()
      }
    }
  },
})
