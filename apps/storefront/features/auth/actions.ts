"use server"

import { cookies, headers } from "next/headers"
import { revalidatePath } from "next/cache"
import { RedirectType } from "next/navigation"
import { hasLocale } from "@workspace/i18n"
import { parseSetCookieHeader, toCookieOptions } from "@workspace/auth/server"
import type { IdentityResult } from "@workspace/theme-contract/definition"
import type { IdentityFormState } from "@workspace/ui/compositions/identity-form"
import { locales } from "@/i18n/config"
import { getPathname, redirect } from "@/i18n/navigation"
import { siteHref } from "@/config/site"
import { getCustomerAuth } from "./server"

async function commit(response: Response) {
  const values = parseSetCookieHeader(response.headers.get("set-cookie") ?? "")
  if (!values.size) throw new Error("SESSION_COOKIE_MISSING")
  const store = await cookies()
  for (const [name, cookie] of values)
    store.set(name, cookie.value, toCookieOptions(cookie))
}
export async function authenticate(
  locale: string,
  mode: "login" | "register",
  _state: IdentityFormState,
  form: FormData
): Promise<IdentityResult> {
  if (!hasLocale(locales, locale)) return { error: "unavailable" }
  const password = form.get("password")
  if (typeof password !== "string") return { error: "invalid" }
  try {
    const requestHeaders = await headers()
    let response: Response
    if (mode === "login") {
      const identifier = form.get("identifier")
      if (typeof identifier !== "string") return { error: "invalid" }
      response = await getCustomerAuth().signInIdentifier(requestHeaders, {
        identifier,
        password,
      })
    } else if (mode === "register") {
      const name = form.get("name"),
        email = form.get("email"),
        username = form.get("username")
      if (
        typeof name !== "string" ||
        typeof email !== "string" ||
        typeof username !== "string"
      )
        return { error: "invalid" }
      response = await getCustomerAuth().signUp(requestHeaders, {
        name,
        email,
        password,
        ...(username ? { username } : {}),
      })
    } else return { error: "invalid" }
    if (!response.ok)
      return {
        error:
          response.status === 429
            ? "rateLimited"
            : response.status >= 500
              ? "unavailable"
              : "invalid",
      }
    await commit(response)
  } catch {
    return { error: "unavailable" }
  }
  return redirect(
    { href: siteHref({ pageId: "account", locale }), locale },
    RedirectType.replace
  )
}
export async function signOut(
  locale: string,
  _state: IdentityFormState,
  _form: FormData
): Promise<IdentityResult> {
  if (!hasLocale(locales, locale)) return { error: "unavailable" }
  try {
    const response = await getCustomerAuth().signOut(await headers())
    if (!response.ok) return { error: "unavailable" }
    await commit(response)
  } catch {
    return { error: "unavailable" }
  }
  return redirect(
    { href: siteHref({ pageId: "home", locale }), locale },
    RedirectType.replace
  )
}
export async function saveProfile(
  locale: string,
  _state: IdentityFormState,
  form: FormData
): Promise<IdentityResult> {
  if (!hasLocale(locales, locale)) return { error: "unavailable" }
  const name = form.get("name"),
    username = form.get("username")
  if (typeof name !== "string" || typeof username !== "string")
    return { error: "invalid" }
  try {
    await getCustomerAuth().updateProfile(await headers(), {
      name,
      ...(username ? { username } : {}),
    })
  } catch {
    return { error: "invalid" }
  }
  revalidatePath(
    getPathname({ locale, href: siteHref({ pageId: "account", locale }) })
  )
  return { success: true }
}
