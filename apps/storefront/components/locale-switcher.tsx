"use client"

import { useTranslations } from "@workspace/i18n"
import { usePageLocale } from "@workspace/theme-contract/navigation"
import { LocaleSelect } from "@workspace/ui/compositions/locale-select"

export function LocaleSwitcher() {
  const t = useTranslations("LocaleSwitcher")
  const { value, options, disabled, select } = usePageLocale()
  return (
    <LocaleSelect
      value={value}
      options={options}
      label={t("label")}
      hideLabel
      disabled={disabled}
      onValueChange={select}
    />
  )
}
