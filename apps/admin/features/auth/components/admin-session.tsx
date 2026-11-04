import { getAdminAccess, getSessionRefreshInterval } from "../server"
import { getLocale } from "@workspace/i18n/server"
import { redirect } from "@/i18n/navigation"
import { routes } from "@/config/routes"
import { SessionRefresh } from "./session-refresh"

// Independent of page rendering; data reads still enforce their own permission.
export async function AdminSession() {
  const access = await getAdminAccess()
  if (access.status === "unauthenticated")
    redirect({ href: routes.login, locale: await getLocale() })
  // The denied screen owns renewal while waiting for an access grant.
  if (access.status !== "authorized") return null
  return <SessionRefresh intervalSeconds={getSessionRefreshInterval()} />
}
