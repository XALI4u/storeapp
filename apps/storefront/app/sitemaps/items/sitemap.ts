import { itemSitemap, itemSitemapIds } from "@/features/seo/item-sitemap"
export const generateSitemaps = itemSitemapIds
export default async function sitemap({ id }: { id: Promise<string> }) {
  return itemSitemap(await id)
}
