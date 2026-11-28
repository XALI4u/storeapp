"use client"

import { createContext, useContext, useTransition, type ReactNode } from "react"
import {
  decodePathname,
  pageHref,
  resolveSiteRoute,
  translatedPageHref,
  type CompiledSite,
  type PageTarget,
} from "./routing/index.ts"

type LocaleOption = Readonly<{ value: string; label: string }>
type Navigation = Readonly<{
  site: CompiledSite
  locale: string
  pathname: string
  options: readonly LocaleOption[]
  localize: (href: string, locale: string) => string
  replace: (href: string, locale: string) => void
}>
const NavigationContext = createContext<Navigation | null>(null)

export function PageNavigationProvider({
  children,
  ...navigation
}: Navigation & { children: ReactNode }) {
  return (
    <NavigationContext.Provider value={navigation}>
      {children}
    </NavigationContext.Provider>
  )
}

function useNavigation() {
  const navigation = useContext(NavigationContext)
  if (!navigation) throw new Error("PAGE_NAVIGATION_PROVIDER_REQUIRED")
  return navigation
}

export type PageTranslations = Readonly<{
  pageId: string
  params: Readonly<Record<string, Readonly<Record<string, string>>>>
}>
const TranslationsContext = createContext<PageTranslations | null>(null)

export function PageTranslationsProvider({
  value,
  children,
}: {
  value: PageTranslations | null
  children: ReactNode
}) {
  return (
    <TranslationsContext.Provider value={value}>
      {children}
    </TranslationsContext.Provider>
  )
}

export const usePageTranslations = () => useContext(TranslationsContext)

export function usePageHref(target: PageTarget) {
  const { site, localize } = useNavigation()
  return localize(pageHref(site, target), target.locale)
}

export function usePageLocale() {
  const { site, locale, pathname, replace, options } = useNavigation()
  const translations = usePageTranslations()
  const [pending, startTransition] = useTransition()
  const segments = decodePathname(pathname)
  const route = segments && resolveSiteRoute(site, locale, segments)
  const match = route && route.kind === "page" ? route : null
  const resourceParams =
    match &&
    translations?.pageId === match.pageId &&
    Object.entries(match.params).every(
      ([key, value]) => translations.params[locale]?.[key] === value
    )
      ? translations.params
      : null
  const dynamic = !!match && Object.keys(match.params).length > 0
  const available =
    dynamic && resourceParams
      ? options.filter((option) => resourceParams[option.value])
      : options
  const disabled = pending || !match || (dynamic && !resourceParams)

  function select(nextLocale: string) {
    if (
      disabled ||
      !match ||
      nextLocale === locale ||
      !available.some((option) => option.value === nextLocale)
    )
      return
    const { search, hash } = window.location
    const href = translatedPageHref(
      site,
      {
        pageId: match.pageId,
        locale,
        params: match.params,
        query: new URLSearchParams(search),
      },
      nextLocale,
      dynamic ? (resourceParams?.[nextLocale] ?? null) : {}
    )
    if (href !== null) startTransition(() => replace(href + hash, nextLocale))
  }

  return { value: locale, options: available, disabled, select }
}
