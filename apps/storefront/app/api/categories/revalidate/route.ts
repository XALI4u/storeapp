import { revalidateTag, revalidatePath } from "next/cache"
import { CATEGORY_CACHE_TAG } from "@workspace/commerce/catalog/categories"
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
  revalidateTag(CATEGORY_CACHE_TAG, { expire: 0 })
  revalidatePath("/robots.txt")
  return new Response(null, { status: 204 })
}
