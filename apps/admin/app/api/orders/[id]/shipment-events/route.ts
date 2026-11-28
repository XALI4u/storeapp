import {
  shipmentTriggerConfigured,
  subscribeToShipment,
} from "@workspace/commerce-jobs/shipment-runs"
import { shipmentContext } from "@/features/orders/shipment-server"

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!(await shipmentContext(id, false))) return new Response(null, { status: 404 })
  if (!shipmentTriggerConfigured()) return new Response(null, { status: 503 })

  const stop = new AbortController()
  const signal = AbortSignal.any([request.signal, stop.signal])
  const encoder = new TextEncoder()
  let latest = Date.now()
  return new Response(new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode(": connected\n\n"))
      try {
        for await (const changedAt of subscribeToShipment(id, signal)) {
          if (signal.aborted) break
          if (changedAt <= latest) continue
          latest = changedAt
          controller.enqueue(encoder.encode("event: shipment\ndata: changed\n\n"))
        }
      } catch {
        if (!signal.aborted)
          controller.enqueue(encoder.encode("event: unavailable\ndata: disconnected\n\n"))
      } finally {
        if (!stop.signal.aborted) controller.close()
      }
    },
    cancel() {
      stop.abort()
    },
  }), {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, no-transform",
    },
  })
}
