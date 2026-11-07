import {
  categorySitemap,
  categorySitemapIds,
} from "@/features/seo/category-sitemap"
export const generateSitemaps = categorySitemapIds
export default async function sitemap({ id }: { id: Promise<string> }) {
  return categorySitemap(await id)
}
