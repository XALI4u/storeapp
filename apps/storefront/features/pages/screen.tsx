import { marketContext } from "@/features/markets/server"
import { HomeScreen } from "./legacy/home"
import { IdentityPage } from "./legacy/identity"
import { isIdentityPage } from "@/config/routes"
import { Suspense, type ReactNode } from "react"
import { cacheLife, cacheTag } from "next/cache"
import { THEME_CACHE_TAG } from "@workspace/theme-contract"
import { CATEGORY_CACHE_TAG } from "@workspace/catalog/categories"
import { PageTranslationsProvider } from "@workspace/theme-contract/navigation"
import { CartActionsProvider } from "@workspace/theme-contract/cart"
import { getTranslations } from "@workspace/i18n/server"
import { mutateCart } from "@/features/cart/actions"
import type {
  RequestSlot,
  PublicBinding,
  ViewContext,
} from "@workspace/theme-contract/definition"
import { loadRegisteredTheme } from "@workspace/themes/server"
import { getRegisteredTheme } from "@workspace/themes/catalog"
import { getStorePresentation } from "@/server/presentation"
import { localeInfo, type Locale } from "@/i18n/config"
import { ThemeView } from "./theme-view"
import { themeImages } from "./view-data"
import { pageResource, resourceLanguageParams } from "./resources"
import {
  publicQueries,
  resolvePublicBindings,
  type PageSearchParams,
  type PublicQueries,
} from "./public-data"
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
  searchParams,
}: {
  pageId: string
  locale: Locale
  params: Readonly<Record<string, string>>
  searchParams?: PageSearchParams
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
  const resource = await pageResource(pageId, locale, params)
  const groups = [
    page.bindings,
    entry.definition.layouts[page.layoutId]!.bindings,
  ]
  const marketKeys = groups.flatMap((bindings) =>
    Object.values(bindings).flatMap((binding) =>
      binding.source === "item-commerce" && binding.params.marketQuery
        ? [
            {
              market: binding.params.marketQuery,
              currency: binding.params.currencyQuery,
              cursor: binding.params.marketsCursorQuery,
            },
          ]
        : []
    )
  )
  const needsQuery = groups.some((bindings) =>
    Object.values(bindings).some(
      (binding) =>
        binding.source === "item-commerce" ||
        ((binding.source === "category-list" ||
          binding.source === "item-list") &&
          binding.params.cursorQuery)
    )
  )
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
          <Suspense
            key={key}
            fallback={<SlotPending source={descriptor.source} />}
          >
            <ThemeRequestSlot
              descriptor={descriptor}
              themeId={snapshot.themeId}
              context={context}
              marketKeys={marketKeys}
              searchParams={searchParams}
            />
          </Suspense>
        ),
      ])
    )
  const renderProps = {
    snapshot,
    pageId,
    locale,
    params,
    resource,
    pageSlots: slots(page.slots),
    layoutSlots: slots(entry.definition.layouts[page.layoutId]!.slots),
  }
  const t = await getTranslations({ locale, namespace: "Cart" })
  const cartMessages = Object.fromEntries(
    (
      [
        "pending",
        "add",
        "saved",
        "unauthenticated",
        "invalid",
        "conflict",
        "unavailable",
        "marketConflict",
        "notInitialized",
        "failed",
        "signIn",
        "cart",
      ] as const
    ).map((key) => [key, t(key)])
  )
  return (
    <CartActionsProvider
      mutate={mutateCart.bind(null, locale)}
      locale={locale}
      messages={cartMessages}
    >
      <PageTranslationsProvider
        value={
          resource
            ? { pageId, params: resourceLanguageParams(pageId, resource) }
            : null
        }
      >
        {needsQuery ? (
          <Suspense
            fallback={<CachedThemePage {...renderProps} queries={{}} pending />}
          >
            <QueryThemePage
              {...renderProps}
              groups={groups}
              marketKeys={marketKeys}
              searchParams={searchParams}
            />
          </Suspense>
        ) : (
          <CachedThemePage {...renderProps} queries={{}} />
        )}
        <Suspense fallback={null}>
          <SessionMaintenance />
        </Suspense>
      </PageTranslationsProvider>
    </CartActionsProvider>
  )
}

async function QueryThemePage({
  groups,
  marketKeys,
  searchParams,
  ...props
}: Omit<Parameters<typeof CachedThemePage>[0], "queries" | "pending"> & {
  groups: readonly Readonly<Record<string, PublicBinding>>[]
  marketKeys: readonly { market: string; currency?: string }[]
  searchParams?: PageSearchParams
}) {
  const queries = { ...(await publicQueries(groups, searchParams)) }
  const missingMarkets = marketKeys.filter(({ market }) => !queries[market])
  if (missingMarkets.length) {
    const { market, currency } = await marketContext(props.locale)
    if (market)
      for (const keys of missingMarkets) {
        queries[keys.market] = market.id
        if (keys.currency && !queries[keys.currency])
          queries[keys.currency] = currency
      }
  }
  return <CachedThemePage {...props} queries={queries} />
}

async function CachedThemePage({
  snapshot,
  pageId,
  locale,
  params,
  pageSlots,
  layoutSlots,
  resource,
  queries,
  pending = false,
}: {
  snapshot: ReadyPresentation
  pageId: string
  locale: Locale
  params: Readonly<Record<string, string>>
  pageSlots: Readonly<Record<string, ReactNode>>
  layoutSlots: Readonly<Record<string, ReactNode>>
  resource: Awaited<ReturnType<typeof pageResource>>
  queries: PublicQueries
  pending?: boolean
}) {
  "use cache"
  cacheTag(THEME_CACHE_TAG)
  const loaded = await loadRegisteredTheme(snapshot.themeId)
  if (loaded.kind !== "defined") throw new Error("THEME_SNAPSHOT_MISMATCH")
  const page = loaded.theme.definition.pages[pageId]!
  const layout = loaded.theme.definition.layouts[page.layoutId]!
  const usesCategories =
    Boolean(resource) ||
    [...Object.values(page.bindings), ...Object.values(layout.bindings)].some(
      (binding) => binding.source !== "store-profile"
    )
  if (usesCategories) cacheLife("minutes")
  else cacheLife("max")
  if (
    resource ||
    [...Object.values(page.bindings), ...Object.values(layout.bindings)].some(
      (binding) => binding.source !== "store-profile"
    )
  )
    cacheTag(CATEGORY_CACHE_TAG)
  const pageData = pending
    ? {}
    : await resolvePublicBindings(
        page.bindings,
        snapshot.store,
        locale,
        resource,
        queries,
        pageId
      )
  const layoutData = await resolvePublicBindings(
    layout.bindings,
    snapshot.store,
    locale,
    resource,
    queries,
    pageId
  )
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
      pageData={pageData}
      layoutData={layoutData}
      pending={pending}
    />
  )
}
