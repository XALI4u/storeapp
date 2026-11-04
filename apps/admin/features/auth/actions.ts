"use server"
import { routes } from "@/config/routes"

import { cookies, headers } from "next/headers"
import { RedirectType } from "next/navigation"
import { hasLocale } from "@workspace/i18n"
import { parseSetCookieHeader, toCookieOptions } from "@workspace/auth/server"
import { redirect } from "@/i18n/navigation"
import { locales } from "@/i18n/config"
import { getAdminAuth } from "./server"
import type { AuthActionState } from "./contracts"

async function commitSessionCookies(response: Response) {
  const values = parseSetCookieHeader(response.headers.get("set-cookie") ?? "")
  if (!values.size)
    throw new Error("Authentication response did not set cookies")
  const store = await cookies()
  for (const [name, cookie] of values)
    store.set(name, cookie.value, toCookieOptions(cookie))
}

export async function signInAction(
  locale: string,
  _previous: AuthActionState,
  form: FormData
): Promise<AuthActionState> {
  if (!hasLocale(locales, locale)) return { error: "unavailable" }
  const identifier = form.get("identifier")
  const password = form.get("password")
  if (typeof identifier !== "string" || typeof password !== "string")
    return { error: "invalid" }
  try {
    const response = await getAdminAuth().signInIdentifier(await headers(), {
      identifier,
      password,
    })
    if (!response.ok)
      return {
        error:
          response.status === 429
            ? "rateLimited"
            : response.status >= 500
              ? "unavailable"
              : "invalid",
      }
    await commitSessionCookies(response)
  } catch {
    return { error: "unavailable" }
  }
  return redirect({ href: routes.dashboard, locale }, RedirectType.replace)
}

export async function signOutAction(
  locale: string,
  _previous: AuthActionState
): Promise<AuthActionState> {
  if (!hasLocale(locales, locale)) return { error: "unavailable" }
  try {
    const response = await getAdminAuth().signOut(await headers())
    if (!response.ok) return { error: "unavailable" }
    await commitSessionCookies(response)
  } catch {
    return { error: "unavailable" }
  }
  return redirect({ href: routes.login, locale }, RedirectType.replace)
}
