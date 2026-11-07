import { getAdminAccess } from "@/features/auth/server"
import { ImageUploadError } from "@/features/media/image"
import {
  mediaResponse,
  removeMedia,
  uploadMedia,
} from "@/features/media/server"
import { getAuthConfig } from "@/server/auth-config"
import { isMediaId } from "@workspace/database/media"

type Context = RouteContext<"/api/media/[id]">

async function authorize(request: Request, write = false) {
  const access = await getAdminAccess()
  if (access.status !== "authorized")
    return new Response(null, {
      status: access.status === "unauthenticated" ? 401 : 403,
    })
  if (write && request.headers.get("origin") !== getAuthConfig().origin)
    return new Response(null, { status: 403 })
  return access
}

export async function GET(request: Request, { params }: Context) {
  const access = await authorize(request)
  if (access instanceof Response) return access
  return mediaResponse((await params).id, false, request.signal)
}

export async function PUT(request: Request, { params }: Context) {
  const access = await authorize(request, true)
  if (access instanceof Response) return access
  const { id } = await params
  let name: string
  try {
    name = decodeURIComponent(request.headers.get("x-upload-name") ?? "").trim()
  } catch {
    return new Response(null, { status: 400 })
  }
  if (!isMediaId(id) || !name || name.length > 255 || /[\p{Cc}]/u.test(name))
    return new Response(null, { status: 400 })
  try {
    const result = await uploadMedia(id, access.userId, name, request)
    return Response.json(result, {
      status: { ready: 200, conflict: 409, unavailable: 503 }[result.status],
    })
  } catch (error) {
    if (error instanceof ImageUploadError)
      return Response.json(
        { status: error.code },
        { status: error.code === "tooLarge" ? 413 : 422 }
      )
    return Response.json({ status: "unavailable" }, { status: 503 })
  }
}

export async function DELETE(request: Request, { params }: Context) {
  const access = await authorize(request, true)
  if (access instanceof Response) return access
  const { id } = await params
  if (!isMediaId(id)) return new Response(null, { status: 400 })
  const status = await removeMedia(id)
  return Response.json(
    { status },
    {
      status: { deleted: 200, inUse: 409, conflict: 409, unavailable: 503 }[
        status
      ],
    }
  )
}
