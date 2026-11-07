"use client"

import {
  createContext,
  useContext,
  type ComponentType,
  type ComponentProps,
  type ReactNode,
  Suspense,
} from "react"
import {
  pageHref,
  type CompiledSite,
  type PageTarget,
} from "./routing/index.ts"

type LinkProps = Omit<ComponentProps<"a">, "href"> & {
  href: string
  locale: string
}
const NavigationContext = createContext<{
  site: CompiledSite
  Link: ComponentType<LinkProps>
  LocaleSwitcher?: ComponentType
} | null>(null)

/** The host supplies its locale-aware link. No application imports in the contract. */
export function PageNavigationProvider({
  site,
  Link,
  children,
  LocaleSwitcher,
}: {
  site: CompiledSite
  Link: ComponentType<LinkProps>
  children: ReactNode
  LocaleSwitcher?: ComponentType
}) {
  return (
    <NavigationContext.Provider value={{ site, Link, LocaleSwitcher }}>
      {children}
    </NavigationContext.Provider>
  )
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
/** Optional host control; authors choose its placement, not its routing implementation. */
export function PageLocaleSwitcher() {
  const navigation = useContext(NavigationContext)
  if (!navigation) throw new Error("PAGE_NAVIGATION_PROVIDER_REQUIRED")
  if (!navigation.LocaleSwitcher) return null
  const Control = navigation.LocaleSwitcher
  return (
    <Suspense fallback={null}>
      <Control />
    </Suspense>
  )
}

export function PageLink({
  pageId,
  locale,
  params,
  query,
  hash,
  ...props
}: PageTarget & Omit<ComponentProps<"a">, "href">) {
  const navigation = useContext(NavigationContext)
  if (!navigation) throw new Error("PAGE_NAVIGATION_PROVIDER_REQUIRED")
  const { Link, site } = navigation
  return (
    <Link
      {...props}
      href={pageHref(site, { pageId, locale, params, query, hash })}
      locale={locale}
    />
  )
}
