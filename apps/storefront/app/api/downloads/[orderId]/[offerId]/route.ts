import {
  digitalObject,
  isDigitalId,
} from "@workspace/commerce/catalog/items/digital-file"
import { getDatabase } from "@workspace/database/server"
import { readCustomerDownload } from "@workspace/commerce/orders/server"
import { downloadStorage } from "@/features/checkout/file-storage"
import { getCustomer } from "@/features/auth/server"
import { getStoreDatabaseConfig } from "@/server/store-config"

export async function GET(
  request: Request,
  { params }: { params: Promise<{ orderId: string; offerId: string }> }
) {
  const headers = { "cache-control": "private, no-store" }
  const reply = (status: number) => new Response(null, { status, headers })
  try {
    const account = await getCustomer()
    if (!account) return reply(404)
    const { orderId, offerId } = await params
    if (!isDigitalId(offerId)) return reply(404)
    const { db } = getDatabase(getStoreDatabaseConfig())
    const file = await readCustomerDownload(db, account.id, orderId, offerId)
    if (!file) return reply(404)
    const result = await downloadStorage().get(digitalObject(file.id), {
      signal: request.signal,
    })
    if (!result.ok) return reply(result.error.code === "not-found" ? 404 : 503)
    if (result.value.metadata.byteLength !== file.byteLength) {
      await result.value.body.cancel().catch(() => {})
      return reply(503)
    }
    const name = encodeURIComponent(file.name).replace(
      /['()*]/g,
      (char) => "%" + char.charCodeAt(0).toString(16).toUpperCase()
    )
    return new Response(result.value.body, {
      headers: {
        ...headers,
        "content-type": "application/octet-stream",
        "content-length": String(file.byteLength),
        "content-disposition": "attachment; filename*=UTF-8''" + name,
        "x-content-type-options": "nosniff",
      },
    })
  } catch {
    return reply(503)
  }
}
