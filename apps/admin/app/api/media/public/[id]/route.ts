import { mediaResponse } from "@/features/media/server"

export async function GET(
  request: Request,
  { params }: RouteContext<"/api/media/public/[id]">
) {
  return mediaResponse((await params).id, true, request.signal)
}
