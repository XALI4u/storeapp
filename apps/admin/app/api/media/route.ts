import { getAdminAccess } from "@/features/auth/server"
import { isMediaId } from "@workspace/database/media"
import { listMedia } from "@/features/media/server"

export async function GET(request: Request) {
  const access = await getAdminAccess()
  if (access.status !== "authorized")
    return new Response(null, {
      status: access.status === "unauthenticated" ? 401 : 403,
    })
  const after = new URL(request.url).searchParams.get("after")
  if (after !== null && !isMediaId(after))
    return new Response(null, { status: 400 })
  return Response.json(await listMedia(after), {
    headers: { "Cache-Control": "no-store" },
  })
}
