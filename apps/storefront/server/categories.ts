import "server-only"
import { cache } from "react"
import { cacheLife, cacheTag } from "next/cache"
import { connectDatabase } from "@workspace/database/server"
import {
  readPublicCategory,
  listPublicCategories,
  parseCategoryCursor,
} from "@workspace/commerce/catalog/categories/public"
import { CATEGORY_CACHE_TAG } from "@workspace/commerce/catalog/categories"
import { publicMediaPath, readReadyMedia } from "@workspace/database/media"
import { locales, type Locale } from "@/i18n/config"
import { getMediaOrigin, getStoreDatabaseConfig } from "./store-config"
import type { PublicCategory } from "@workspace/commerce/catalog/categories"
import type { ImageView } from "@workspace/theme-contract/definition"

export const getCategoryResource = cache(
  async (locale: Locale, slug: string) => {
    "use cache"
    cacheLife("minutes")
    cacheTag(CATEGORY_CACHE_TAG)
    const { db } = await connectDatabase(getStoreDatabaseConfig())
    const category = await readPublicCategory(db, locale, slug, locales)
    if (!category) return null
    return {
      ...category,
      image: (await images([category])).get(category.id) ?? null,
    }
  }
)
async function images(items: readonly PublicCategory[]) {
  const ids = [
    ...new Set(items.flatMap((item) => (item.imageId ? [item.imageId] : []))),
  ]
  const result = new Map<string, ImageView>()
  if (!ids.length) return result
  const { db } = await connectDatabase(getStoreDatabaseConfig())
  const records = new Map(
    (await readReadyMedia(db, ids)).map((record) => [record._id, record])
  )
  const origin = getMediaOrigin()
  for (const item of items) {
    const record = item.imageId && records.get(item.imageId)
    if (record)
      result.set(item.id, {
        width: record.width,
        height: record.height,
        src: new URL(publicMediaPath(record._id), origin).href,
        alt: item.imageAlt,
      })
  }
  return result
}
export async function getCategoryList(
  locale: Locale,
  parentId: string | null,
  cursor: string | null
) {
  "use cache"
  cacheLife("minutes")
  cacheTag(CATEGORY_CACHE_TAG)
  const { db } = await connectDatabase(getStoreDatabaseConfig())
  const result = await listPublicCategories(
    db,
    locale,
    parentId,
    parseCategoryCursor(cursor),
    locales
  )
  const resolved = await images(result.items)
  return {
    ...result,
    items: result.items.map((item) => ({
      ...item,
      image: resolved.get(item.id) ?? null,
    })),
  }
}
