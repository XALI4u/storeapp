import { CAPABILITIES as C } from "@workspace/auth/access"
import {
  assignDigitalFile,
  digitalItemExists,
} from "@workspace/commerce/catalog/items/digital-file"
import { connectDatabase } from "@workspace/database/server"
import { getAdminAuth } from "@/features/auth/server"
import { getAuthConfig } from "@/server/auth-config"
import {
  DigitalUploadError,
  uploadDigitalFile,
} from "@/features/catalog/digital-upload"

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const reply = (status: number) => new Response(null, { status })
  const config = getAuthConfig()
  if (request.headers.get("origin") !== config.origin) return reply(403)
  const access = await getAdminAuth().getAccess(request.headers, [
    C.catalogWrite,
    C.offersWrite,
    C.offersPublish,
  ])
  if (access.status !== "authorized") return reply(403)
  const { id } = await params
  if (!request.body) return reply(400)
  let name: string
  try {
    name = decodeURIComponent(request.headers.get("x-file-name") ?? "")
  } catch {
    return reply(400)
  }
  try {
    const { db } = await connectDatabase(config.database)
    if (!(await digitalItemExists(db, id))) return reply(404)
    const { file } = await uploadDigitalFile(
      name,
      Number(request.headers.get("content-length")),
      request.body,
      request.signal
    )
    await assignDigitalFile(db, id, file)
    return reply(204)
  } catch (error) {
    return reply(error instanceof DigitalUploadError ? error.status : 503)
  }
}
