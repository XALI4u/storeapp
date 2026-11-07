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
import { usePageTranslations } from "@workspace/theme-contract/navigation"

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
  const translations = usePageTranslations()
  const resourceParams =
    match &&
    match.kind === "page" &&
    translations?.pageId === match.pageId &&
    Object.entries(match.params).every(
      ([key, value]) => translations.params[locale]?.[key] === value
    )
      ? translations.params
      : null
  const available = resourceParams
    ? options.filter((option) => resourceParams[option.value])
    : options

  return (
    <LocaleSelect
      value={locale}
      options={available}
      label={t("label")}
      disabled={
        isPending ||
        !match ||
        match.kind !== "page" ||
        (Object.keys(match.params).length > 0 && !resourceParams)
      }
      onValueChange={(nextLocale) => {
        if (isPending || !hasLocale(locales, nextLocale)) return

        if (!match || match.kind !== "page") return
        const params = Object.keys(match.params).length
          ? (resourceParams?.[nextLocale] ?? null)
          : {}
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
