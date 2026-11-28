import { pageSeo } from "@workspace/seo"
import "server-only"
import type { Metadata, MetadataRoute } from "next"
import { cacheLife, cacheTag } from "next/cache"
import { getTranslations } from "@workspace/i18n/server"
import { THEME_CACHE_TAG } from "@workspace/theme-contract"
import { isThemePageDisabled } from "@workspace/theme-contract/definition"
import { getPathname } from "@/i18n/navigation"
import { site } from "@/config/site"
import { identityHeadings, isIdentityPage } from "@/config/routes"
import { locales, type Locale } from "@/i18n/config"
import { hasLocale } from "@workspace/i18n"
import { getStorePresentation } from "@/server/presentation"
import { getSeoConfig } from "@/server/seo-config"
import { getRegisteredTheme } from "@workspace/themes/catalog"
import { metadataText, publicBindings } from "../pages/view-data"
import { createSeoUrls } from "./urls"
import { ITEM_CACHE_TAG } from "@workspace/commerce/catalog/items"
import { CATEGORY_CACHE_TAG } from "@workspace/commerce/catalog/categories"
import { pageResource, resourceLanguageParams } from "../pages/resources"
import { publicQueries, type PageSearchParams } from "../pages/public-data"

function seoUrls(config: ReturnType<typeof getSeoConfig>) {
  return createSeoUrls(site, config.origin, (locale, href) => {
    if (!hasLocale(locales, locale)) throw new Error("UNSUPPORTED_LINK_LOCALE")
    return getPathname({ locale, href })
  })
}

export async function pageMetadata(
  pageId: string,
  locale: Locale,
  params: Readonly<Record<string, string>>,
  searchParams?: PageSearchParams
): Promise<Metadata> {
  const presentation = await getStorePresentation()
  let paginated = false
  if (presentation.status === "ready" && presentation.kind === "defined") {
    const entry = getRegisteredTheme(presentation.themeId)
    if (entry.kind !== "defined") throw new Error("THEME_SNAPSHOT_MISMATCH")
    if (isThemePageDisabled(entry.definition, pageId))
      return { robots: { index: false, follow: false } }
    const page = entry.definition.pages[pageId]
    if (page)
      paginated = Object.values(
        await publicQueries(
          [page.bindings, entry.definition.layouts[page.layoutId]!.bindings],
          searchParams
        )
      ).some(Boolean)
  }
  const resource =
    presentation.status === "ready"
      ? await pageResource(pageId, locale, params)
      : null
  return cachedPageMetadata(
    pageId,
    locale,
    params,
    presentation,
    paginated,
    resource
  )
}

async function cachedPageMetadata(
  pageId: string,
  locale: Locale,
  params: Readonly<Record<string, string>>,
  presentation: Awaited<ReturnType<typeof getStorePresentation>>,
  paginated: boolean,
  resource: Awaited<ReturnType<typeof pageResource>>
): Promise<Metadata> {
  "use cache"
  if (site.definition.routes[pageId]?.resource) cacheLife("minutes")
  else cacheLife("max")
  cacheTag(THEME_CACHE_TAG)
  const config = getSeoConfig()
  if (
    isIdentityPage(pageId) &&
    (presentation.status === "not-ready" || presentation.kind === "legacy")
  ) {
    const t = await getTranslations({ locale, namespace: "Account" })
    return {
      title: t(identityHeadings[pageId]),
      robots: { index: false, follow: false },
    }
  }
  if (presentation.status === "not-ready") {
    const t = await getTranslations({ locale, namespace: "Store" })
    return {
      title: t("notConfiguredTitle"),
      description: t("notConfiguredDescription"),
      robots: { index: false, follow: false },
    }
  }
  if (resource) {
    cacheTag(
      site.definition.routes[pageId]?.resource?.source === "item"
        ? ITEM_CACHE_TAG
        : CATEGORY_CACHE_TAG
    )
    const index =
      site.definition.routes[pageId]!.indexing === "index" && !paginated
    return pageSeo(
      {
        title: resource.seoTitle || resource.name,
        description:
          resource.seoDescription || resource.description || undefined,
        index,
        image: resource.image
          ? {
              url: resource.image.src,
              width: resource.image.width,
              height: resource.image.height,
            }
          : undefined,
      },
      config.index,
      index && config.index
        ? seoUrls(config).alternates(
            pageId,
            locale,
            params,
            resourceLanguageParams(pageId, resource)
          )
        : undefined
    )
  }
  let title: string
  let description: string | undefined
  let image: { url: string; width: number; height: number } | undefined
  if (presentation.kind === "defined") {
    const entry = getRegisteredTheme(presentation.themeId)
    if (entry.kind !== "defined") throw new Error("THEME_SNAPSHOT_MISMATCH")
    const page = entry.definition.pages[pageId]
    if (!page) throw new Error(`THEME_PAGE_NOT_IMPLEMENTED: ${pageId}`)
    const metadataBindings = new Set(
      [page.metadata.title, page.metadata.description].flatMap((source) =>
        source.kind === "data" ? [source.binding] : []
      )
    )
    const data = publicBindings(
      Object.fromEntries(
        Object.entries(page.bindings).filter(([key]) =>
          metadataBindings.has(key)
        )
      ),
      presentation.store
    )
    const messages = entry.definition.messages[locale]!.strings
    title = metadataText(page.metadata.title, messages, data)
    description = metadataText(page.metadata.description, messages, data)
    if (page.metadata.image) {
      if (page.metadata.image.kind !== "asset")
        throw new Error("MEDIA_SOURCE_NOT_AVAILABLE")
      const asset = entry.definition.assets.images[page.metadata.image.id]!
      image = {
        url: new URL(asset.src, config.origin).href,
        width: asset.width,
        height: asset.height,
      }
    }
  } else if (pageId === "home") {
    title = presentation.store.name
    description = (await getTranslations({ locale, namespace: "Store" }))(
      "preparing"
    )
  } else {
    throw new Error(`THEME_PAGE_NOT_IMPLEMENTED: ${pageId}`)
  }
  const index =
    site.definition.routes[pageId]!.indexing === "index" && !paginated
  return pageSeo(
    { title, description, image, index },
    config.index,
    index && config.index
      ? seoUrls(config).alternates(pageId, locale, params)
      : undefined
  )
}

export async function siteSitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache"
  cacheLife("max")
  cacheTag(THEME_CACHE_TAG)
  const config = getSeoConfig()
  if (!config.index || (await getStorePresentation()).status !== "ready")
    return []
  return seoUrls(config).sitemap()
}

export async function publishedResourcePages(pages: readonly string[]) {
  if (!pages.length || !getSeoConfig().index) return []
  const presentation = await getStorePresentation()
  if (presentation.status !== "ready") return []
  if (presentation.kind !== "defined") return pages
  const theme = getRegisteredTheme(presentation.themeId)
  if (theme.kind !== "defined") throw new Error("THEME_SNAPSHOT_MISMATCH")
  const definition = theme.definition
  return pages.filter((pageId) => !isThemePageDisabled(definition, pageId))
}
