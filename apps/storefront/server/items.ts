import { CATEGORY_CACHE_TAG } from "@workspace/commerce/catalog/categories"
import "server-only"
import { cache } from "react"
import { cacheLife, cacheTag } from "next/cache"
import { connectDatabase } from "@workspace/database/server"
import {
  readPublicItem,
  listPublicItems,
  parseItemCursor,
} from "@workspace/commerce/catalog/items/public"
import { ITEM_CACHE_TAG } from "@workspace/commerce/catalog/items"
import { publicMediaPath, readReadyMedia } from "@workspace/database/media"
import { locales, type Locale } from "@/i18n/config"
import { getMediaOrigin, getStoreDatabaseConfig } from "./store-config"
import type { PublicItem } from "@workspace/commerce/catalog/items"
import type { ImageView } from "@workspace/theme-contract/definition"

export const getItemResource = cache(async (locale: Locale, slug: string) => {
  "use cache"
  cacheLife("minutes")
  cacheTag(ITEM_CACHE_TAG, CATEGORY_CACHE_TAG)
  const { db } = await connectDatabase(getStoreDatabaseConfig())
  const category = await readPublicItem(db, locale, slug, locales)
  if (!category) return null
  return {
    ...category,
    image: (await images([category])).get(category.id) ?? null,
  }
})
async function images(items: readonly PublicItem[]) {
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
export async function getItemList(
  locale: Locale,
  categoryId: string | null,
  cursor: string | null,
  offerMode?: "digital"
) {
  "use cache"
  cacheLife("minutes")
  cacheTag(ITEM_CACHE_TAG, CATEGORY_CACHE_TAG)
  const { db } = await connectDatabase(getStoreDatabaseConfig())
  const result = await listPublicItems(db, locale, locales, {
    after: parseItemCursor(cursor),
    offerMode,
    ...(categoryId ? { categoryId } : {}),
  })
  const resolved = await images(result.items)
  return {
    ...result,
    items: result.items.map((item) => ({
      ...item,
      image: resolved.get(item.id) ?? null,
    })),
  }
}
