import type { ShipmentState } from "@workspace/shipping/tracking"
import type { readSandboxShipment } from "@workspace/shipping/dispatch"

export type ShipmentView = {
  state: ShipmentState | null
  requestState: "queued" | "failed" | null
  tracking: string | null
  otoOrderId: string | null
  checkedAt: string | null
  registeredWithoutShipment: boolean
  accepted: boolean
  canCorrectRecipient: boolean
  hasLabel: boolean
  error: { code: string; message: string | null } | null
}

export function shipmentView(
  shipment: Awaited<ReturnType<typeof readSandboxShipment>>,
  requestState: ShipmentView["requestState"] = null
): ShipmentView | null {
  if (!shipment && !requestState) return null
  const registeredWithoutShipment =
    shipment?.state === "requested" &&
    (shipment.providerStatus === "new" ||
      shipment.providerStatus === "branchAssigned")
  return {
    requestState,
    state: shipment?.state ?? null,
    tracking: shipment?.tracking ?? null,
    otoOrderId: shipment?.otoOrderId ?? null,
    checkedAt: shipment?.checkedAt?.toISOString() ?? null,
    registeredWithoutShipment,
    accepted: Boolean(shipment?.requestAcceptedAt),
    error: shipment?.shipmentError
      ? {
          code: shipment.shipmentError.code,
          message: shipment.shipmentError.message ?? null,
        }
      : null,
    canCorrectRecipient:
      registeredWithoutShipment &&
      requestState !== "queued" &&
      !shipment?.shipmentId &&
      !shipment.correctionStartedAt,
    hasLabel:
      Boolean(shipment?.shipmentId) &&
      shipment?.state !== "cancelled" &&
      shipment?.state !== "cancel-requested",
  }
}
