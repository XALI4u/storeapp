import { getAdminAccess, getSessionRefreshInterval } from "../server"
import { getLocale } from "@workspace/i18n/server"
import { redirect } from "@/i18n/navigation"
import { routes } from "@/config/routes"
import { SessionRefresh } from "./session-refresh"
import type { ReactNode } from "react"
import { AccessDenied } from "./access-denied"

// Gates the entire shell; pages and operations still enforce their own permission.
export async function AdminSession({ children }: { children: ReactNode }) {
  const access = await getAdminAccess()
  if (access.status === "unauthenticated")
    redirect({ href: routes.login, locale: await getLocale() })
  // The denied screen owns renewal while waiting for an access grant.
  if (access.status !== "authorized") return <AccessDenied />
  return (
    <>
      <SessionRefresh intervalSeconds={getSessionRefreshInterval()} />
      {children}
    </>
  )
}
