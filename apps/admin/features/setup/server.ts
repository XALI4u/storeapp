import "server-only"
import { headers } from "next/headers"
import { createSetupService } from "@workspace/auth/setup"
import { getAuthConfig, getSetupPolicy } from "@/server/auth-config"
import { SETUP_PATH, SETUP_COOKIE } from "@workspace/auth/paths"
import { locales } from "@/i18n/config"

export { SETUP_COOKIE }
let service: ReturnType<typeof createSetupService> | undefined

export function getSetupPasswordPolicy() {
  return getAuthConfig().password
}

export function getSetupService() {
  return (service ??= createSetupService(getAuthConfig(), getSetupPolicy(), {
    supportedLocales: locales,
  }))
}

export async function setupClientKey() {
  const name = getAuthConfig().rateLimit.trustedIpHeader
  const value = name ? (await headers()).get(name) : null
  // An unavailable/untrusted address shares a restrictive bucket, never a bypass.
  return value && !value.includes(",") ? value : "unresolved"
}

export function setupCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: new URL(getAuthConfig().origin).protocol === "https:",
    path: SETUP_PATH,
  }
}
