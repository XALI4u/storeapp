import "server-only"
import { cache } from "react"
import { headers } from "next/headers"
import { createCustomerAuth, getSessionCookie } from "@workspace/auth/server"
import { CUSTOMER_SESSION_AUDIENCE } from "@workspace/auth/paths"
import { getAuthConfig } from "@/server/auth-config"

let service: ReturnType<typeof createCustomerAuth> | undefined
export function getCustomerAuth(): ReturnType<typeof createCustomerAuth> {
  return (service ??= createCustomerAuth(getAuthConfig()))
}
export const getCustomer = cache(async () => {
  const requestHeaders = await headers()
  if (
    !getSessionCookie(requestHeaders, {
      cookiePrefix: CUSTOMER_SESSION_AUDIENCE,
    })
  )
    return null
  return getCustomerAuth().getAccount(requestHeaders)
})
