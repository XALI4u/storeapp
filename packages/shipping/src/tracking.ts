export type ShipmentState =
  | "requested"
  | "created"
  | "picked-up"
  | "in-transit"
  | "delivered"
  | "returned"
  | "cancel-requested"
  | "cancelled"

export function shipmentIsFinal(state: ShipmentState) {
  return state === "delivered" || state === "returned" || state === "cancelled"
}
