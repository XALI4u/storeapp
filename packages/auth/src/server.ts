import "server-only"

import { betterAuth } from "better-auth"
import { APIError, createAuthMiddleware } from "better-auth/api"
import { mongodbAdapter } from "@better-auth/mongo-adapter"
import { getDatabase } from "@workspace/database/server"
import type { AuthConfig } from "./config.ts"
import {
  ACCESS_GRANTS_COLLECTION,
  resolveAdminAccess,
  type AccessGrant,
} from "./access.ts"
import { createRateLimitStorage } from "./rate-limit.ts"
import { AUTH_BASE_PATH, AUTH_ROUTES, AUTH_URLS } from "./paths.ts"
import { storeSchemaPlugin } from "./setup/schema.ts"

export { getSessionCookie } from "better-auth/cookies"
export { parseSetCookieHeader, toCookieOptions } from "better-auth/cookies"

export function createAdminAuth(config: AuthConfig) {
  const { client } = getDatabase(config.database)
  // Authorization reads must not inherit a secondary read preference from the URI.
  const db = client.db(config.database.name, { readPreference: "primary" })
  const storage = createRateLimitStorage(db, config.secret, config.cookiePrefix)
  const auth = betterAuth({
    baseURL: config.origin,
    basePath: AUTH_BASE_PATH,
    secret: config.secret,
    trustedOrigins: [config.origin],
    database: mongodbAdapter(db, { client, transaction: true }),
    emailAndPassword: {
      enabled: true,
      // Public account creation is not part of the administration auth surface.
      disableSignUp: true,
      minPasswordLength: config.password.minLength,
      maxPasswordLength: config.password.maxLength,
    },
    session: {
      ...config.session,
      cookieCache: { enabled: false },
      additionalFields: {
        audience: {
          type: "string",
          required: true,
          defaultValue: config.cookiePrefix,
          input: false,
        },
      },
    },
    advanced: {
      cookiePrefix: config.cookiePrefix,
      ipAddress: config.rateLimit.trustedIpHeader
        ? { ipAddressHeaders: [config.rateLimit.trustedIpHeader] }
        : undefined,
    },
    rateLimit: {
      enabled: true,
      window: config.rateLimit.window,
      max: config.rateLimit.max,
      customStorage: storage,
      customRules: {
        [AUTH_ROUTES.signIn]: {
          window: config.rateLimit.signInWindow,
          max: config.rateLimit.signInMax,
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== AUTH_ROUTES.signIn) return
        const email: unknown = ctx.body?.email
        if (typeof email !== "string") return
        // Account protection also covers direct server API calls and missing IPs.
        const result = await storage.consume(`account:${email.toLowerCase()}`, {
          window: config.rateLimit.signInWindow,
          max: config.rateLimit.signInMax,
        })
        if (!result.allowed) {
          ctx.setHeader("Retry-After", String(result.retryAfter))
          throw new APIError("TOO_MANY_REQUESTS", { code: "RATE_LIMITED" })
        }
      }),
    },
    plugins: [
      storeSchemaPlugin,
      {
        id: "administration-surface",
        async onRequest(request) {
          const path = new URL(request.url).pathname
          const allowed =
            (request.method === "GET" && path === AUTH_URLS.session) ||
            (request.method === "POST" &&
              ([AUTH_URLS.signIn, AUTH_URLS.signOut] as string[]).includes(
                path
              ))
          if (!allowed)
            return {
              response: Response.json({ code: "NOT_FOUND" }, { status: 404 }),
            }
        },
      },
    ],
  })

  // Dispatch in-process through the same public HTTP handler: retain origin,
  // endpoint allowlist and atomic request/account rate limits in Server Actions.
  function mutateSession(path: string, headers: Headers, body: unknown) {
    const requestHeaders = new Headers(headers)
    requestHeaders.delete("content-length")
    requestHeaders.delete("transfer-encoding")
    requestHeaders.set("Content-Type", "application/json")
    return auth.handler(
      new Request(new URL(path, config.origin), {
        method: "POST",
        headers: requestHeaders,
        body: JSON.stringify(body),
      })
    )
  }

  return {
    auth,
    signIn(headers: Headers, credentials: { email: string; password: string }) {
      return mutateSession(AUTH_URLS.signIn, headers, credentials)
    },
    signOut(headers: Headers) {
      return mutateSession(AUTH_URLS.signOut, headers, {})
    },
    sessionRefreshInterval: config.session.updateAge,
    async getAccess(headers: Headers) {
      const session = await auth.api.getSession({
        headers,
        query: { disableCookieCache: true, disableRefresh: true },
      })
      if (session && session.session.audience !== config.cookiePrefix)
        return { status: "unauthenticated" } as const
      return resolveAdminAccess(session?.user.id ?? null, (userId) =>
        db.collection<AccessGrant>(ACCESS_GRANTS_COLLECTION).findOne({ userId })
      )
    },
  }
}
