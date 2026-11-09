import type { MetadataRoute } from "next"
import { sitemapLocations as itemSitemapLocations } from "@/features/seo/item-sitemap"
import { sitemapLocations } from "@/features/seo/category-sitemap"
import { getSeoConfig } from "@/server/seo-config"
export default async function robots(): Promise<MetadataRoute.Robots> {
  const config = getSeoConfig()
  return {
    rules: config.index
      ? { userAgent: "*", allow: "/" }
      : { userAgent: "*", disallow: "/" },
    sitemap: config.index
      ? [
          ...new Set([
            ...(await sitemapLocations()),
            ...(await itemSitemapLocations()),
          ]),
        ]
      : undefined,
  }
}
