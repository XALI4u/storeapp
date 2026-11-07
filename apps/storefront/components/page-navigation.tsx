"use client"

import type { ComponentProps, ReactNode } from "react"
import { PageNavigationProvider } from "@workspace/theme-contract/navigation"
import { hasLocale } from "@workspace/i18n"
import { Link } from "@/i18n/navigation"
import { locales } from "@/i18n/config"
import { site } from "@/config/site"
import { LocaleSwitcher } from "./locale-switcher"

function LocaleLink({
  locale,
  ...props
}: Omit<ComponentProps<typeof Link>, "locale"> & { locale: string }) {
  if (!hasLocale(locales, locale)) throw new Error("UNSUPPORTED_LINK_LOCALE")
  return <Link {...props} locale={locale} />
}
export function PageNavigation({ children }: { children: ReactNode }) {
  return (
    <PageNavigationProvider
      site={site}
      Link={LocaleLink}
      LocaleSwitcher={LocaleSwitcher}
    >
      {children}
    </PageNavigationProvider>
  )
}
