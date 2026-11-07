import { HomeScreen } from "./legacy/home"
import { IdentityPage } from "./legacy/identity"
import { isIdentityPage } from "@/config/routes"
import { Suspense, type ReactNode } from "react"
import { cacheLife, cacheTag } from "next/cache"
import { THEME_CACHE_TAG } from "@workspace/theme-contract"
import type {
  RequestSlot,
  ViewContext,
} from "@workspace/theme-contract/definition"
import { loadRegisteredTheme } from "@workspace/themes/server"
import { getRegisteredTheme } from "@workspace/themes/catalog"
import { getStorePresentation } from "@/server/presentation"
import { localeInfo, type Locale } from "@/i18n/config"
import { ThemeView } from "./theme-view"
import { themeImages } from "./view-data"
import {
  ThemeRequestSlot,
  SlotPending,
  SessionMaintenance,
} from "./request-slot"

type ReadyPresentation = Extract<
  Awaited<ReturnType<typeof getStorePresentation>>,
  { kind: "defined" }
>
export async function SiteScreen({
  pageId,
  locale,
  params,
}: {
  pageId: string
  locale: Locale
  params: Readonly<Record<string, string>>
}) {
  const snapshot = await getStorePresentation()
  if (snapshot.status === "not-ready" || snapshot.kind === "legacy") {
    if (isIdentityPage(pageId)) return <IdentityPage pageId={pageId} />
    if (pageId === "home" || snapshot.status === "not-ready")
      return <HomeScreen snapshot={snapshot} />
    throw new Error(`THEME_PAGE_NOT_IMPLEMENTED: ${pageId}`)
  }
  const entry = getRegisteredTheme(snapshot.themeId)
  if (entry.kind !== "defined") throw new Error("THEME_SNAPSHOT_MISMATCH")
  const page = entry.definition.pages[pageId]
  if (!page) throw new Error(`THEME_PAGE_NOT_IMPLEMENTED: ${pageId}`)
  const context = {
    locale,
    direction: localeInfo[locale].direction,
    settings: snapshot.settings,
    messages: entry.definition.messages[locale]!.strings,
  }
  const slots = (definitions: Readonly<Record<string, RequestSlot>>) =>
    Object.fromEntries(
      Object.entries(definitions).map(([key, descriptor]) => [
        key,
        descriptor.visibility &&
        snapshot.settings[descriptor.visibility] === false ? null : (
          <Suspense key={key} fallback={<SlotPending />}>
            <ThemeRequestSlot
              descriptor={descriptor}
              themeId={snapshot.themeId}
              context={context}
            />
          </Suspense>
        ),
      ])
    )
  return (
    <>
      <CachedThemePage
        snapshot={snapshot}
        pageId={pageId}
        locale={locale}
        params={params}
        pageSlots={slots(page.slots)}
        layoutSlots={slots(entry.definition.layouts[page.layoutId]!.slots)}
      />
      <Suspense fallback={null}>
        <SessionMaintenance />
      </Suspense>
    </>
  )
}

async function CachedThemePage({
  snapshot,
  pageId,
  locale,
  params,
  pageSlots,
  layoutSlots,
}: {
  snapshot: ReadyPresentation
  pageId: string
  locale: Locale
  params: Readonly<Record<string, string>>
  pageSlots: Readonly<Record<string, ReactNode>>
  layoutSlots: Readonly<Record<string, ReactNode>>
}) {
  "use cache"
  cacheLife("max")
  cacheTag(THEME_CACHE_TAG)
  const loaded = await loadRegisteredTheme(snapshot.themeId)
  if (loaded.kind !== "defined") throw new Error("THEME_SNAPSHOT_MISMATCH")
  const context: ViewContext = {
    store: snapshot.store,
    locale,
    direction: localeInfo[locale].direction,
    params,
    settings: snapshot.settings,
    messages: loaded.theme.definition.messages[locale]!.strings,
    images: themeImages(
      loaded.theme,
      snapshot.settings,
      locale,
      snapshot.media
    ),
  }
  return (
    <ThemeView
      theme={loaded.theme}
      pageId={pageId}
      context={context}
      pageSlots={pageSlots}
      layoutSlots={layoutSlots}
    />
  )
}
