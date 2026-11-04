import "server-only"
import { readAuthConfig } from "@workspace/auth/config"
import { CUSTOMER_SESSION_AUDIENCE } from "@workspace/auth/paths"
import { locales, defaultLocale, localeCookieName } from "@/i18n/config"

export function getAuthConfig() {
  return {
    ...readAuthConfig(process.env, {
      originKey: "STOREFRONT_URL",
      cookiePrefix: CUSTOMER_SESSION_AUDIENCE,
    }),
    localization: { locales, defaultLocale, cookieName: localeCookieName },
  }
}
