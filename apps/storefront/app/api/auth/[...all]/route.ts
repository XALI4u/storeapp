import { getCustomerAuth } from "@/features/auth/server"
async function handle(request: Request) {
  try {
    const response = await getCustomerAuth().auth.handler(request)
    response.headers.set("Cache-Control", "private, no-store")
    return response
  } catch {
    return Response.json(
      { code: "AUTH_UNAVAILABLE" },
      { status: 503, headers: { "Cache-Control": "private, no-store" } }
    )
  }
}
export { handle as GET, handle as POST }
