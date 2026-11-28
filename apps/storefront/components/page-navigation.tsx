"use client"

import type { ReactNode } from "react"
import { hasLocale, useLocale } from "@workspace/i18n"
import { PageNavigationProvider } from "@workspace/theme-contract/navigation"
import { SecurePaymentProvider } from "@workspace/theme-contract/checkout"

import { mountSecurePayment } from "@/features/checkout/moyasar-client"
import { getPathname, usePathname, useRouter } from "@/i18n/navigation"
import { localeInfo, locales } from "@/i18n/config"
import { site } from "@/config/site"

const options = locales.map((value) => ({
  value,
  label: localeInfo[value].label,
}))

function localize(href: string, locale: string) {
  if (!hasLocale(locales, locale)) throw new Error("UNSUPPORTED_LINK_LOCALE")
  return getPathname({ href, locale })
}

export function PageNavigation({ children }: { children: ReactNode }) {
  const locale = useLocale()
  const pathname = usePathname()
  const router = useRouter()

  return (
    <PageNavigationProvider
      site={site}
      locale={locale}
      pathname={pathname}
      options={options}
      localize={localize}
      replace={(href, nextLocale) => {
        if (hasLocale(locales, nextLocale))
          router.replace(href, { locale: nextLocale })
      }}
    >
      <SecurePaymentProvider mount={mountSecurePayment}>
        {children}
      </SecurePaymentProvider>
    </PageNavigationProvider>
  )
}
