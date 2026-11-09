import "server-only"
import { notFound } from "next/navigation"
import { pageHref, type PageTarget } from "@workspace/theme-contract/routing"
import { ThemeValidationError } from "@workspace/theme-contract/definition"
import { site } from "@/config/site"
import type { Locale } from "@/i18n/config"
import { getItemResource } from "@/server/items"
import { getCategoryResource } from "@/server/categories"

/** A path's resource identity is site-owned, independently of the selected theme. */
export async function pageResource(
  pageId: string,
  locale: Locale,
  params: Readonly<Record<string, string>>
) {
  const resource = site.definition.routes[pageId]?.resource
  if (!resource) return null
  const category = await (
    resource.source === "item" ? getItemResource : getCategoryResource
  )(locale, params[resource.param]!)
  if (!category) notFound()
  return category
}
export function categoryTarget(
  pageId: string,
  locale: string,
  slug: string
): PageTarget | null {
  const resource = site.definition.routes[pageId]?.resource
  if (!resource) throw new Error("CATEGORY_ROUTE_REQUIRED")
  const target = { pageId, locale, params: { [resource.param]: slug } }
  try {
    pageHref(site, target)
    return target
  } catch (error) {
    // A static or technical route can shadow a resource slug in one language.
    if (
      error instanceof ThemeValidationError &&
      error.issues.every((issue) =>
        ["SHADOWED_ROUTE_PARAMETERS", "RESERVED_ROUTE"].includes(issue.code)
      )
    )
      return null
    throw error
  }
}
export function resourceLanguageParams(
  pageId: string,
  category: NonNullable<Awaited<ReturnType<typeof pageResource>>>
) {
  return Object.fromEntries(
    Object.entries(category.translatedSlugs).flatMap(([locale, slug]) => {
      const target = categoryTarget(pageId, locale, slug)
      return target ? [[locale, target.params!]] : []
    })
  )
}
