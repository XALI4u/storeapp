"use client"

import { useTransition } from "react"
import { hasLocale, useLocale, useTranslations } from "@workspace/i18n"
import { LocaleSelect } from "@workspace/ui/compositions/locale-select"
import { useSearchParams } from "next/navigation"

import { localeInfo, locales } from "@/i18n/config"
import { usePathname, useRouter } from "@/i18n/navigation"
import {
  decodePathname,
  resolveSiteRoute,
  translatedPageHref,
} from "@workspace/theme-contract/routing"
import { site } from "@/config/site"

const options = locales.map((value) => ({
  value,
  label: localeInfo[value].label,
}))

export function LocaleSwitcher() {
  const locale = useLocale()
  const t = useTranslations("LocaleSwitcher")
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const segments = decodePathname(pathname)
  const match = segments && resolveSiteRoute(site, locale, segments)

  return (
    <LocaleSelect
      value={locale}
      options={options}
      label={t("label")}
      disabled={
        isPending ||
        !match ||
        match.kind !== "page" ||
        Object.keys(match.params).length > 0
      }
      onValueChange={(nextLocale) => {
        if (isPending || !hasLocale(locales, nextLocale)) return

        if (!match || match.kind !== "page") return
        // No resource source exists yet to translate dynamic resource slugs.
        // Static pages can switch directly; dynamic sources must supply a map.
        const params = Object.keys(match.params).length ? null : {}
        const href = translatedPageHref(
          site,
          {
            pageId: match.pageId,
            locale,
            params: match.params,
            query: searchParams,
          },
          nextLocale,
          params
        )
        if (href === null) return
        startTransition(() =>
          router.replace(href + window.location.hash, { locale: nextLocale })
        )
      }}
    />
  )
}
