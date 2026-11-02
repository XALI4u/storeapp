"use client"

import { useTransition } from "react"
import { hasLocale, useLocale, useTranslations } from "@workspace/i18n"
import { LocaleSelect } from "@workspace/ui/compositions/locale-select"
import { useSearchParams } from "next/navigation"

import { localeInfo, locales } from "@/i18n/config"
import { usePathname, useRouter } from "@/i18n/navigation"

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

  return (
    <LocaleSelect
      value={locale}
      options={options}
      label={t("label")}
      disabled={isPending}
      onValueChange={(nextLocale) => {
        if (isPending || !hasLocale(locales, nextLocale)) return

        const query = searchParams.toString()
        const href =
          pathname + (query ? `?${query}` : "") + window.location.hash
        startTransition(() => router.replace(href, { locale: nextLocale }))
      }}
    />
  )
}
