import "server-only"
import { readAuthConfig } from "@workspace/auth/config"
import { ADMIN_SESSION_AUDIENCE } from "@workspace/auth/paths"
import { readSetupPolicy } from "@workspace/auth/setup-policy"
import { locales, defaultLocale, localeCookieName } from "@/i18n/config"

export function getAuthConfig() {
  const config = readAuthConfig(process.env, {
    originKey: "ADMIN_URL",
    cookiePrefix: ADMIN_SESSION_AUDIENCE,
  })
  return {
    ...config,
    localization: { locales, defaultLocale, cookieName: localeCookieName },
  }
}

export function getSetupPolicy() {
  return readSetupPolicy(process.env)
}
