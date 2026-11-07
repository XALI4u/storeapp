"use client"

import {
  createContext,
  useContext,
  type ComponentType,
  type ComponentProps,
  type ReactNode,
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
} | null>(null)

/** The host supplies its locale-aware link. No application imports in the contract. */
export function PageNavigationProvider({
  site,
  Link,
  children,
}: {
  site: CompiledSite
  Link: ComponentType<LinkProps>
  children: ReactNode
}) {
  return (
    <NavigationContext.Provider value={{ site, Link }}>
      {children}
    </NavigationContext.Provider>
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
