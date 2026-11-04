import "server-only"
import { headers } from "next/headers"
import { getLocale, getTranslations } from "@workspace/i18n/server"
import type { Capability } from "@workspace/auth/access"
import { getAdminAuth } from "@/features/auth/server"
import { redirect } from "@/i18n/navigation"
import { routes } from "@/config/routes"

// Presentation page size, shared by identity lists and their next/previous links.
export const IDENTITY_PAGE_SIZE = 20
export function pageOffset(value: unknown) {
  return typeof value === "string" &&
    /^\d+$/.test(value) &&
    Number.isSafeInteger(Number(value))
    ? Number(value)
    : 0
}
export async function identityAccess(required: readonly Capability[] = []) {
  const requestHeaders = await headers()
  const access = await getAdminAuth().getAccess(requestHeaders, required)
  if (access.status === "unauthenticated")
    redirect({ href: routes.login, locale: await getLocale() })
  return access.status === "authorized" ? requestHeaders : null
}
export async function actionLabels(
  submit: "save" | "ban" | "unban" | "revoke" | "issue"
) {
  const t = await getTranslations("Identity")
  return {
    submit: t(submit),
    pending: t("pending"),
    saved: t("saved"),
    failed: t("failed"),
    secret: t("secret"),
  }
}
