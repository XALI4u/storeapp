import { revalidatePath, revalidateTag } from "next/cache"
import { THEME_CACHE_TAG } from "@workspace/theme-contract"
import { isRevalidationAuthorized } from "@workspace/themes/revalidation"
import { getRevalidationSecret } from "@/server/store-config"
export async function POST(request: Request) {
  if (
    !isRevalidationAuthorized(
      request.headers.get("authorization"),
      getRevalidationSecret()
    )
  )
    return new Response(null, { status: 401 })
  revalidateTag(THEME_CACHE_TAG, { expire: 0 })
  // Expire the prerendered route outputs as well as the shared presentation.
  revalidatePath("/[locale]/[[...path]]", "page")
  revalidatePath("/sitemap.xml")
  revalidatePath("/robots.txt")
  return new Response(null, { status: 204 })
}
