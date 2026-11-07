import { createSeoUrls as createUrls } from "@workspace/seo"
import { pageHref, type CompiledSite } from "@workspace/theme-contract/routing"

/** Adapt the compiled site once; themes supply no URL or indexing machinery. */
export function createSeoUrls(
  site: CompiledSite,
  origin: string,
  localize: (locale: string, href: string) => string
) {
  return createUrls({
    origin,
    locales: site.policy.locales,
    href: (pageId, locale, params) =>
      localize(locale, pageHref(site, { pageId, locale, params })),
    staticPages: Object.keys(site.definition.routes).filter(
      (pageId) =>
        site.definition.routes[pageId]!.indexing === "index" &&
        site.routes[site.policy.locales[0]!]!.find(
          (route) => route.pageId === pageId
        )!.segments.every((part) => part.kind === "static")
    ),
  })
}
