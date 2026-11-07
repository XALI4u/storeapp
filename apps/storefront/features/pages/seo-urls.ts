import { pageHref, type CompiledSite } from "@workspace/theme-contract/routing"

export function createSeoUrls(
  site: CompiledSite,
  origin: string,
  localize: (locale: string, href: string) => string
) {
  const url = (
    pageId: string,
    locale: string,
    params: Readonly<Record<string, string>>
  ) =>
    new URL(
      localize(locale, pageHref(site, { pageId, locale, params })),
      origin
    ).href
  const languages = (pageId: string) =>
    Object.fromEntries(
      site.policy.locales.map((locale) => [locale, url(pageId, locale, {})])
    )
  return {
    alternates(
      pageId: string,
      locale: string,
      params: Readonly<Record<string, string>>
    ) {
      return {
        canonical: url(pageId, locale, params),
        languages: Object.keys(params).length ? undefined : languages(pageId),
      }
    },
    sitemap() {
      return site.policy.locales.flatMap((locale) =>
        site.routes[locale]!.filter(
          (route) =>
            site.definition.routes[route.pageId]!.indexing === "index" &&
            route.segments.every((part) => part.kind === "static")
        ).map((route) => ({
          url: url(route.pageId, locale, {}),
          alternates: { languages: languages(route.pageId) },
        }))
      )
    },
  }
}
