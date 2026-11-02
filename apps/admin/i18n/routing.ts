import { defineRouting } from "@workspace/i18n/routing"
import { defaultLocale, locales } from "@/i18n/config"

export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: "never",
  localeCookie: {
    name: "admin-locale",
  },
})
