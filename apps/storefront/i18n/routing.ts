import { defineRouting } from "@workspace/i18n/routing"
import { defaultLocale, locales, localeCookieName } from "@/i18n/config"

export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: "always",
  localeCookie: {
    name: localeCookieName,
  },
})
