import { getAdminAuth } from "@/features/auth/server"

async function handle(request: Request) {
  try {
    const response = await getAdminAuth().auth.handler(request)
    response.headers.set("Cache-Control", "private, no-store")
    return response
  } catch {
    // Configuration/DB failures must not become a successful or anonymous session.
    return Response.json(
      { code: "AUTH_UNAVAILABLE" },
      { status: 503, headers: { "Cache-Control": "private, no-store" } }
    )
  }
}

export { handle as GET, handle as POST }
