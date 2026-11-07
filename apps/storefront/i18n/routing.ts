import { defineRouting } from "@workspace/i18n/routing"
import { defaultLocale, locales, localeCookieName } from "@/i18n/config"

export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: "always",
  // Page identity and translated paths are owned by site.ts, not prefix swapping.
  alternateLinks: false,
  localeCookie: {
    name: localeCookieName,
  },
})
