import { cacheLife, cacheTag } from "next/cache"
import { getLocale, getTranslations } from "@workspace/i18n/server"
import { loadTheme } from "@workspace/themes/server"
import { THEME_CACHE_TAG } from "@workspace/theme-contract"
import type { ReactNode } from "react"
import { localeInfo, type Locale } from "@/i18n/config"
import { LocaleSwitcher } from "@/components/locale-switcher"
import { StoreLayout } from "@/components/store-layout"
import { getStorePresentation } from "@/server/presentation"
import { CustomerMenu } from "@/features/auth/components/customer-menu"

export async function HomeScreen() {
  const locale = await getLocale()
  // Request-dependent controls are opaque composition slots, never awaited here.
  return (
    <CachedHomePage
      locale={locale}
      headerActions={<LocaleSwitcher />}
      customer={<CustomerMenu />}
    />
  )
}

async function CachedHomePage({
  locale,
  headerActions,
  customer,
}: {
  locale: Locale
  headerActions: ReactNode
  customer: ReactNode
}) {
  "use cache"
  cacheLife("max")
  cacheTag(THEME_CACHE_TAG)
  const t = await getTranslations({ locale, namespace: "Store" })
  const presentation = await getStorePresentation()
  if (presentation.status === "not-ready")
    return (
      <div data-store-state="not-ready">
        <a href="#store-content" className="sr-only focus:not-sr-only">
          {t("skipContent")}
        </a>
        <main
          id="store-content"
          tabIndex={-1}
          className="mx-auto grid min-h-svh max-w-3xl content-center gap-4 p-8"
        >
          <h1 className="text-3xl font-semibold">{t("notConfiguredTitle")}</h1>
          <p className="text-muted-foreground">
            {t("notConfiguredDescription")}
          </p>
        </main>
      </div>
    )
  const { store, themeId, settings } = presentation
  const { layout, Home } = await loadTheme(themeId)
  const view = { ...store, locale, direction: localeInfo[locale].direction }
  return (
    <div data-store-theme={themeId}>
      <StoreLayout
        layout={layout}
        store={view}
        settings={settings}
        skipLabel={t("skipContent")}
        headerActions={headerActions}
        customer={customer}
      >
        <Home
          store={view}
          content={
            <p className="text-sm leading-loose text-muted-foreground">
              {t("preparing")}
            </p>
          }
        />
      </StoreLayout>
    </div>
  )
}
