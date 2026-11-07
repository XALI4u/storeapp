/** Public SEO policy. No React, framework, theme, environment or database imports. */
// https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap
export const MAX_SITEMAP_URLS = 50000
export function seoOrigin(value: string): string {
  let origin: URL
  try {
    origin = new URL(value)
  } catch {
    throw new Error("INVALID_SEO_ORIGIN")
  }
  if (
    !["http:", "https:"].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash
  )
    throw new Error("INVALID_SEO_ORIGIN")
  return origin.origin
}

export type SeoParams = Readonly<Record<string, string>>
export type SeoAlternates = {
  canonical: string
  languages?: Record<string, string>
}
export type SeoPage = {
  title: string
  description?: string
  index: boolean
  image?: { url: string; width: number; height: number }
}

/** The host supplies published paths; this package never guesses resource translations. */
export function createSeoUrls({
  origin,
  locales,
  href,
  staticPages,
}: {
  origin: string
  locales: readonly string[]
  href: (pageId: string, locale: string, params: SeoParams) => string
  staticPages: readonly string[]
}) {
  const trustedOrigin = seoOrigin(origin)
  if (
    !locales.length ||
    locales.some((locale) => !locale.trim()) ||
    new Set(locales).size !== locales.length
  )
    throw new Error("INVALID_SEO_LOCALES")
  if (new Set(staticPages).size !== staticPages.length)
    throw new Error("DUPLICATE_SEO_PAGE")
  const url = (pageId: string, locale: string, params: SeoParams) => {
    if (!locales.includes(locale)) throw new Error("UNSUPPORTED_SEO_LOCALE")
    const pathname = href(pageId, locale, params)
    if (
      !pathname.startsWith("/") ||
      pathname.startsWith("//") ||
      /[\\?#]/.test(pathname)
    )
      throw new Error("INVALID_SEO_PATH")
    const target = new URL(pathname, trustedOrigin)
    if (target.origin !== trustedOrigin) throw new Error("INVALID_SEO_PATH")
    return target.href
  }
  const languages = (pageId: string) =>
    Object.fromEntries(
      locales.map((locale) => [locale, url(pageId, locale, {})])
    )
  return {
    alternates(
      pageId: string,
      locale: string,
      params: SeoParams,
      translations?: Readonly<Record<string, SeoParams>>
    ): SeoAlternates {
      return {
        canonical: url(pageId, locale, params),
        languages: translations
          ? Object.fromEntries(
              Object.entries(translations).map(([language, translated]) => [
                language,
                url(pageId, language, translated),
              ])
            )
          : Object.keys(params).length
            ? undefined
            : languages(pageId),
      }
    },
    sitemap() {
      return locales.flatMap((locale) =>
        staticPages.map((pageId) => ({
          url: url(pageId, locale, {}),
          alternates: { languages: languages(pageId) },
        }))
      )
    },
  }
}

/** The environment and page must both permit indexing; private pages cannot opt in. */
export function pageSeo(
  page: SeoPage,
  indexingEnabled: boolean,
  alternates?: SeoAlternates
) {
  if (!page.title.trim()) throw new Error("MISSING_SEO_TITLE")
  const index = indexingEnabled && page.index
  return {
    title: page.title,
    description: page.description,
    robots: { index, follow: index },
    alternates: index ? alternates : undefined,
    openGraph: page.image ? { images: [page.image] } : undefined,
  }
}
