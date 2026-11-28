import { revalidateTag, revalidatePath } from "next/cache"
import { MARKET_CACHE_TAG } from "@workspace/commerce/markets"
import { ITEM_CACHE_TAG } from "@workspace/commerce/catalog/items"
import { isRevalidationAuthorized } from "@workspace/revalidation/server"
import { getRevalidationSecret } from "@/server/store-config"
export async function POST(request: Request) {
  if (
    !isRevalidationAuthorized(
      request.headers.get("authorization"),
      getRevalidationSecret()
    )
  )
    return new Response(null, { status: 401 })
  revalidateTag(MARKET_CACHE_TAG, { expire: 0 })
  revalidateTag(ITEM_CACHE_TAG, { expire: 0 })
  revalidatePath("/robots.txt")
  return new Response(null, { status: 204 })
}
