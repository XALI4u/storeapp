import "server-only"
import { idempotencyKeys, runs, tasks } from "@trigger.dev/sdk"
import type { processShipment } from "../trigger/shipments.ts"

export const shipmentTaskId = "process-sandbox-shipment"
export const shipmentChanged = "shipmentChanged"

export type ShipmentCommand =
  | { id: string; kind: "request"; revision: string }
  | { id: string; kind: "sync"; maintenance?: true }
  | { id: string; kind: "cancel" }
  | { id: string; kind: "notify" }

function shipmentTag(id: string) {
  return "shipment:" + id
}

export function shipmentTriggerConfigured() {
  return /^tr_dev_\S+$/.test(process.env.TRIGGER_SECRET_KEY ?? "")
}

export async function triggerShipment(command: ShipmentCommand, operation: string): Promise<string> {
  const run = await tasks.trigger<typeof processShipment>(shipmentTaskId, command, {
    tags: [shipmentTag(command.id)],
    concurrencyKey: command.id,
    idempotencyKey: await idempotencyKeys.create([shipmentTag(command.id), command.kind, operation], { scope: "global" }),
  })
  return run.id
}

export async function* subscribeToShipment(id: string, signal: AbortSignal): AsyncGenerator<number> {
  const updates = runs.subscribeToRunsWithTag<typeof processShipment>(
    shipmentTag(id), { skipColumns: ["payload", "output"] }, { signal }
  )
  for await (const run of updates) {
    const changedAt = run.metadata?.[shipmentChanged]
    if (typeof changedAt === "number") yield changedAt
  }
}
