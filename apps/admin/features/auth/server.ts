import "server-only"

import { cache } from "react"
import { headers } from "next/headers"
import { createAdminAuth, getSessionCookie } from "@workspace/auth/server"
import { getAuthConfig } from "@/server/auth-config"
import { ADMIN_SESSION_AUDIENCE } from "@workspace/auth/paths"

// Cookie namespace is the administration session contract, separate from storefront.
let service: ReturnType<typeof createAdminAuth> | undefined

export function getSessionRefreshInterval() {
  return getAdminAuth().sessionRefreshInterval
}

export function getAdminAuth(): ReturnType<typeof createAdminAuth> {
  return (service ??= createAdminAuth(getAuthConfig()))
}

// React cache is request-local in RSC; no authorization result survives a reload.
export const getAdminAccess = cache(async () => {
  const requestHeaders = await headers()
  // An absent session can be rejected without opening a database connection.
  // Presence alone never grants access: Better Auth validates it below.
  if (
    !getSessionCookie(requestHeaders, { cookiePrefix: ADMIN_SESSION_AUDIENCE })
  )
    return { status: "unauthenticated" } as const
  return getAdminAuth().getAccess(requestHeaders)
})
