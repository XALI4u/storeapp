import { shipmentContext } from "@/features/orders/shipment-server"

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const context = await shipmentContext(id, false)
  if (!context) return new Response(null, { status: 404 })
  try {
    const label = await context.dispatch.label(id)
    return label
      ? new Response(label, {
          headers: {
            "content-type": "application/pdf",
            "content-disposition": 'inline; filename="shipping-label.pdf"',
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
          },
        })
      : new Response(null, { status: 404 })
  } catch {
    return new Response(null, {
      status: 502,
      headers: { "cache-control": "private, no-store" },
    })
  }
}
