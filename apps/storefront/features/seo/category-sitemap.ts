import "server-only"
import { cacheLife, cacheTag } from "next/cache"
import type { MetadataRoute } from "next"
import { MAX_SITEMAP_URLS } from "@workspace/seo"
import { CATEGORY_CACHE_TAG } from "@workspace/catalog/categories"
import {
  countPublishedCategories,
  readCategorySitemapBatch,
} from "@workspace/catalog/categories/public"
import { connectDatabase } from "@workspace/database/server"
import { site } from "@/config/site"
import { locales } from "@/i18n/config"
import { getStoreDatabaseConfig } from "@/server/store-config"
import { getStorePresentation } from "@/server/presentation"
import { getSeoConfig } from "@/server/seo-config"
import { getPathname } from "@/i18n/navigation"
import { categoryTarget } from "../pages/resources"
import { pageHref } from "@workspace/theme-contract/routing"
import { THEME_CACHE_TAG } from "@workspace/theme-contract"

const pages = Object.entries(site.definition.routes)
  .filter(
    ([, route]) =>
      route.resource?.source === "category" && route.indexing === "index"
  )
  .map(([id]) => id)
const batchSize = Math.max(
  1,
  Math.floor(MAX_SITEMAP_URLS / Math.max(1, locales.length * pages.length))
)
async function enabled() {
  return (
    pages.length > 0 &&
    getSeoConfig().index &&
    (await getStorePresentation()).status === "ready"
  )
}

export async function categorySitemapIds() {
  "use cache"
  cacheLife("minutes")
  cacheTag(CATEGORY_CACHE_TAG, THEME_CACHE_TAG)
  if (!(await enabled())) return [{ id: "0" }]
  const { db } = await connectDatabase(getStoreDatabaseConfig())
  const count = await countPublishedCategories(db)
  return Array.from(
    { length: Math.max(1, Math.ceil(count / batchSize)) },
    (_, id) => ({ id: String(id) })
  )
}
export async function categorySitemap(
  id: string
): Promise<MetadataRoute.Sitemap> {
  "use cache"
  cacheLife("minutes")
  cacheTag(CATEGORY_CACHE_TAG, THEME_CACHE_TAG)
  if (
    !/^\d+$/.test(id) ||
    !Number.isSafeInteger(Number(id) * batchSize) ||
    !(await enabled())
  )
    return []
  const { db } = await connectDatabase(getStoreDatabaseConfig())
  const rows = await readCategorySitemapBatch(
    db,
    Number(id) * batchSize,
    batchSize,
    locales
  )
  const origin = getSeoConfig().origin,
    result: MetadataRoute.Sitemap = []
  for (const row of rows)
    for (const pageId of pages) {
      const languages = Object.fromEntries(
        locales.flatMap((locale) => {
          const slug = row.translatedSlugs[locale]
          const target = slug ? categoryTarget(pageId, locale, slug) : null
          return target
            ? [
                [
                  locale,
                  new URL(
                    getPathname({ locale, href: pageHref(site, target) }),
                    origin
                  ).href,
                ],
              ]
            : []
        })
      )
      for (const url of Object.values(languages))
        result.push({
          url,
          lastModified: row.updatedAt,
          alternates: { languages },
        })
    }
  return result
}
export async function sitemapLocations() {
  "use cache"
  cacheLife("minutes")
  cacheTag(CATEGORY_CACHE_TAG, THEME_CACHE_TAG)
  const origin = getSeoConfig().origin
  const urls = [new URL("/sitemap.xml", origin).href]
  if (await enabled())
    for (const { id } of await categorySitemapIds())
      urls.push(new URL(`/sitemaps/categories/sitemap/${id}.xml`, origin).href)
  return urls
}
