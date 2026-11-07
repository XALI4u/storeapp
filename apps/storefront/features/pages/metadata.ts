import "server-only"
import type { Metadata, MetadataRoute } from "next"
import { cacheLife, cacheTag } from "next/cache"
import { getTranslations } from "@workspace/i18n/server"
import { THEME_CACHE_TAG } from "@workspace/theme-contract"
import { getPathname } from "@/i18n/navigation"
import { site } from "@/config/site"
import { identityHeadings, isIdentityPage } from "@/config/routes"
import { locales, type Locale } from "@/i18n/config"
import { hasLocale } from "@workspace/i18n"
import { getStorePresentation } from "@/server/presentation"
import { readSeoConfig } from "./seo-config"
import { getRegisteredTheme } from "@workspace/themes/catalog"
import { metadataText, publicBindings } from "./theme-view"
import { createSeoUrls } from "./seo-urls"

function seoUrls() {
  return createSeoUrls(
    site,
    readSeoConfig(process.env).origin,
    (locale, href) => {
      if (!hasLocale(locales, locale))
        throw new Error("UNSUPPORTED_LINK_LOCALE")
      return getPathname({ locale, href })
    }
  )
}

export async function pageMetadata(
  pageId: string,
  locale: Locale,
  params: Readonly<Record<string, string>>
): Promise<Metadata> {
  return cachedPageMetadata(
    pageId,
    locale,
    params,
    await getStorePresentation()
  )
}

async function cachedPageMetadata(
  pageId: string,
  locale: Locale,
  params: Readonly<Record<string, string>>,
  presentation: Awaited<ReturnType<typeof getStorePresentation>>
): Promise<Metadata> {
  "use cache"
  cacheLife("max")
  cacheTag(THEME_CACHE_TAG)
  const config = readSeoConfig(process.env)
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
  let title: string
  let description: string | undefined
  let image: { url: string; width: number; height: number } | undefined
  if (presentation.kind === "defined") {
    const entry = getRegisteredTheme(presentation.themeId)
    if (entry.kind !== "defined") throw new Error("THEME_SNAPSHOT_MISMATCH")
    const page = entry.definition.pages[pageId]
    if (!page) throw new Error(`THEME_PAGE_NOT_IMPLEMENTED: ${pageId}`)
    const data = publicBindings(page.bindings, presentation.store)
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
    config.index && site.definition.routes[pageId]!.indexing === "index"
  return {
    title,
    description,
    openGraph: image ? { images: [image] } : undefined,
    robots: { index, follow: index },
    alternates: index
      ? seoUrls().alternates(pageId, locale, params)
      : undefined,
  }
}

export async function siteSitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache"
  cacheLife("max")
  cacheTag(THEME_CACHE_TAG)
  if (
    !readSeoConfig(process.env).index ||
    (await getStorePresentation()).status !== "ready"
  )
    return []
  return seoUrls().sitemap()
}
