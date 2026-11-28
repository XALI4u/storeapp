import "server-only"
import { AsyncLocalStorage } from "node:async_hooks"
import { getSessionCookie } from "better-auth/cookies"

import { betterAuth } from "better-auth"
import {
  APIError,
  createAuthMiddleware,
  getAuthoritativeSessionFromCtx,
} from "better-auth/api"
import { mongodbAdapter } from "@better-auth/mongo-adapter"
import { getDatabase } from "@workspace/database/server"
import type { AuthConfig } from "./config.ts"
import {
  ACCESS_GRANTS_COLLECTION,
  resolveAdminAccess,
  type AccessGrant,
  CAPABILITIES,
  API_KEY_SCOPES,
  isCapability,
  isIdentityBanned,
  type Capability,
} from "./access.ts"
import { identityDatabase } from "./identity-indexes.ts"
import { identityPlugins, ADMIN_OPERATIONS } from "./plugins.ts"
import { createRateLimitStorage } from "./rate-limit.ts"
import { AUTH_BASE_PATH, AUTH_ROUTES, AUTH_URLS } from "./paths.ts"
import {
  storeSchemaPlugin,
  INSTALLATION_COLLECTION,
  INSTALLATION_KEY,
} from "./setup/schema.ts"

export { getSessionCookie } from "better-auth/cookies"
export { parseSetCookieHeader, toCookieOptions } from "better-auth/cookies"

export function createAdminAuth(config: AuthConfig) {
  return createIdentityAuth(config, "admin")
}

/** Shared identity, separate cookie namespace and session audience. */
export function createCustomerAuth(config: AuthConfig) {
  return createIdentityAuth(config, "customer")
}

function createIdentityAuth(config: AuthConfig, surface: "admin" | "customer") {
  const { client, db: database } = getDatabase(config.database)
  // Authorization reads must not inherit a secondary read preference from the URI.
  const db = identityDatabase(database)
  // This authority is closure-local; no header/body can opt into privileged calls.
  const keyOperation = new AsyncLocalStorage<boolean>()
  const readGrant = (userId: string) =>
    db
      .collection<AccessGrant>(ACCESS_GRANTS_COLLECTION)
      .findOne(
        { userId },
        { projection: { _id: 0, userId: 1, capabilities: 1, disabled: 1 } }
      )
  const publicPaths: string[] = [
    AUTH_ROUTES.signIn,
    AUTH_ROUTES.signOut,
    AUTH_ROUTES.session,
    "/sign-in/username",
    ...(surface === "customer" ? [AUTH_ROUTES.signUp] : []),
  ]
  const belongsHere = (session: {
    audience?: unknown
    surface?: unknown
    [key: string]: unknown
  }) =>
    session.audience === config.cookiePrefix &&
    (session.surface === surface ||
      (surface === "admin" && session.surface == null))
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
      disableSignUp: surface !== "customer",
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
        surface: {
          type: "string",
          required: true,
          defaultValue: surface,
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
        [AUTH_ROUTES.signUp]: {
          window: config.rateLimit.signInWindow,
          max: config.rateLimit.signInMax,
        },
        [AUTH_ROUTES.signIn]: {
          window: config.rateLimit.signInWindow,
          max: config.rateLimit.signInMax,
        },
        "/sign-in/username": {
          window: config.rateLimit.signInWindow,
          max: config.rateLimit.signInMax,
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (keyOperation.getStore()) return
        // An absent session stays connection-free; real operations must be able
        // to recover the cached client after an earlier connection failure.
        const sessionOnly =
          ctx.path === AUTH_ROUTES.session || ctx.path === AUTH_ROUTES.signOut
        if (
          !sessionOnly ||
          (ctx.headers &&
            getSessionCookie(ctx.headers, {
              cookiePrefix: config.cookiePrefix,
            }))
        )
          await client.connect()
        if (ctx.path === AUTH_ROUTES.signUp && surface === "customer") {
          const allowed = ["name", "email", "password", "username"]
          if (Object.keys(ctx.body ?? {}).some((key) => !allowed.includes(key)))
            throw new APIError("BAD_REQUEST", {
              code: "INVALID_REGISTRATION_FIELDS",
            })
          if (
            !(await db
              .collection(INSTALLATION_COLLECTION)
              .findOne(
                { key: INSTALLATION_KEY, status: "complete" },
                { projection: { _id: 1 } }
              ))
          )
            throw new APIError("FORBIDDEN", { code: "STORE_NOT_READY" })
        }
        if (
          ctx.path === AUTH_ROUTES.session ||
          ctx.path === AUTH_ROUTES.signOut
        ) {
          const session = await getAuthoritativeSessionFromCtx(ctx)
          if (session && !belongsHere(session.session))
            throw new APIError("UNAUTHORIZED", {
              code: "SESSION_AUDIENCE_MISMATCH",
            })
          return
        }
        const capability = ctx.path ? ADMIN_OPERATIONS[ctx.path] : undefined
        if (capability) {
          if (surface !== "admin")
            throw new APIError("FORBIDDEN", { code: "FORBIDDEN" })
          const session = await getAuthoritativeSessionFromCtx(ctx)
          if (!session || !belongsHere(session.session))
            throw new APIError("UNAUTHORIZED", { code: "UNAUTHORIZED" })
          if (isIdentityBanned(session.user))
            throw new APIError("FORBIDDEN", { code: "FORBIDDEN" })
          const access = await resolveAdminAccess(session.user.id, readGrant, [
            capability,
          ])
          if (access.status !== "authorized")
            throw new APIError("FORBIDDEN", { code: "FORBIDDEN" })
          return
        }
        if (!ctx.path || !publicPaths.includes(ctx.path))
          throw new APIError("FORBIDDEN", { code: "OPERATION_DISABLED" })
        if (
          ctx.path !== AUTH_ROUTES.signIn &&
          ctx.path !== "/sign-in/username" &&
          ctx.path !== AUTH_ROUTES.signUp
        )
          return
        let email: unknown =
          ctx.path === "/sign-in/username"
            ? ctx.body?.username
            : ctx.body?.email
        if (typeof email !== "string") return
        // Username and email aliases share an account budget; no public availability endpoint.
        if (ctx.path === "/sign-in/username") {
          const user = await ctx.context.adapter.findOne<{ email: string }>({
            model: "user",
            where: [{ field: "username", value: email.toLowerCase() }],
          })
          email = user?.email ?? email
        }
        if (typeof email !== "string") return
        {
          const ip = config.rateLimit.trustedIpHeader
            ? ctx.headers?.get(config.rateLimit.trustedIpHeader)
            : null
          const result = await storage.consume(
            `sign-in-network:${ip ?? "unresolved"}`,
            {
              window: config.rateLimit.signInWindow,
              max: config.rateLimit.signInMax,
            }
          )
          if (!result.allowed)
            throw new APIError("TOO_MANY_REQUESTS", { code: "RATE_LIMITED" })
        }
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
      ...identityPlugins(config),
      {
        id: "administration-surface",
        async onRequest(request) {
          const path = new URL(request.url).pathname
          const allowed =
            (request.method === "GET" && path === AUTH_URLS.session) ||
            (request.method === "POST" &&
              (
                [
                  AUTH_URLS.signIn,
                  AUTH_URLS.signOut,
                  `${AUTH_BASE_PATH}/sign-in/username`,
                  ...(surface === "customer"
                    ? [`${AUTH_BASE_PATH}${AUTH_ROUTES.signUp}`]
                    : []),
                ] as string[]
              ).includes(path)) ||
            (surface === "admin" &&
              Object.hasOwn(
                ADMIN_OPERATIONS,
                path.slice(AUTH_BASE_PATH.length)
              ))
          if (!allowed)
            return {
              response: Response.json({ code: "NOT_FOUND" }, { status: 404 }),
            }
        },
      },
    ],
  })

  async function getAccess(
    headers: Headers,
    required: readonly Capability[] = [CAPABILITIES.access]
  ) {
    if (surface !== "admin") return { status: "forbidden" } as const
    const session = await auth.api
      .getSession({
        headers,
        query: { disableCookieCache: true, disableRefresh: true },
      })
      .catch((error: unknown) => {
        if (error instanceof APIError && error.statusCode === 401) return null
        throw error
      })
    if (!session || !belongsHere(session.session))
      return { status: "unauthenticated" } as const
    if (isIdentityBanned(session.user)) return { status: "forbidden" } as const
    return resolveAdminAccess(session.user.id, readGrant, required)
  }
  async function requireAccess(
    headers: Headers,
    required: readonly Capability[]
  ) {
    const access = await getAccess(headers, required)
    if (access.status !== "authorized")
      throw new APIError(
        access.status === "unauthenticated" ? "UNAUTHORIZED" : "FORBIDDEN",
        { code: "FORBIDDEN" }
      )
    return access.userId
  }

  async function currentSession(headers: Headers) {
    const session = await auth.api
      .getSession({
        headers,
        query: { disableCookieCache: true, disableRefresh: true },
      })
      .catch((error: unknown) => {
        if (error instanceof APIError && error.statusCode === 401) return null
        throw error
      })
    if (
      !session ||
      !belongsHere(session.session) ||
      isIdentityBanned(session.user)
    )
      return null
    return session
  }
  async function requireSession(headers: Headers) {
    const session = await currentSession(headers)
    if (!session) throw new APIError("UNAUTHORIZED", { code: "UNAUTHORIZED" })
    return session
  }
  function userView(user: {
    id: string
    name: string
    email: string
    username?: string | null
    banned?: boolean | null
  }) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      username: user.username ?? "",
      banned: user.banned === true,
    }
  }
  // UI pagination contract; callers provide an explicit bounded page size.
  function pagination(offset: number, limit: number) {
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100
    )
      throw new APIError("BAD_REQUEST", { code: "INVALID_PAGE" })
    return { offset, limit }
  }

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
    signInIdentifier(
      headers: Headers,
      credentials: { identifier: string; password: string }
    ) {
      const identifier = credentials.identifier.trim()
      return identifier.includes("@")
        ? mutateSession(AUTH_URLS.signIn, headers, {
            email: identifier,
            password: credentials.password,
          })
        : mutateSession(
            `${AUTH_BASE_PATH}${AUTH_ROUTES.signInUsername}`,
            headers,
            { username: identifier, password: credentials.password }
          )
    },
    signUp(
      headers: Headers,
      input: {
        name: string
        email: string
        password: string
        username?: string
      }
    ) {
      return mutateSession(
        `${AUTH_BASE_PATH}${AUTH_ROUTES.signUp}`,
        headers,
        input
      )
    },
    async getAccount(headers: Headers) {
      const session = await currentSession(headers)
      return session ? { ...userView(session.user), createdAt: session.user.createdAt } : null
    },
    async updateProfile(
      headers: Headers,
      input: { name: string; username?: string }
    ) {
      await requireSession(headers)
      if (surface === "admin") await requireAccess(headers, [])
      if (
        typeof input.name !== "string" ||
        !input.name.trim() ||
        Object.keys(input).some((key) => !["name", "username"].includes(key))
      )
        throw new APIError("BAD_REQUEST", { code: "INVALID_PROFILE" })
      return keyOperation.run(true, () =>
        auth.api.updateUser({
          headers,
          body: {
            name: input.name.trim(),
            ...(input.username ? { username: input.username } : {}),
          },
        })
      )
    },
    async getCapabilities(headers: Headers) {
      const userId = await requireAccess(headers, [])
      return (await readGrant(userId))!.capabilities.filter(isCapability)
    },
    async listUsers(
      headers: Headers,
      offset: number,
      limit: number,
      search?: string
    ) {
      await requireAccess(headers, [CAPABILITIES.usersRead])
      const page = pagination(offset, limit)
      const result = await auth.api.listUsers({
        headers,
        query: {
          ...page,
          sortBy: "createdAt",
          sortDirection: "desc",
          ...(search
            ? ({
                searchValue: search,
                searchField: "email",
                searchOperator: "contains",
              } as const)
            : {}),
        },
      })
      return { users: result.users.map(userView), total: result.total }
    },
    async getUser(headers: Headers, userId: string) {
      await requireAccess(headers, [CAPABILITIES.usersRead])
      const user = await auth.api.getUser({ headers, query: { id: userId } })
      const grant = await readGrant(userId)
      return {
        ...userView(user),
        capabilities: grant?.capabilities.filter(isCapability) ?? [],
        disabled: grant?.disabled ?? false,
      }
    },
    async setUserBanned(headers: Headers, userId: string, banned: boolean) {
      await requireAccess(headers, [CAPABILITIES.usersBan])
      return banned
        ? auth.api.banUser({ headers, body: { userId } })
        : auth.api.unbanUser({ headers, body: { userId } })
    },
    async listUserSessions(headers: Headers, userId: string) {
      await requireAccess(headers, [CAPABILITIES.sessionsRead])
      const result = await auth.api.listUserSessions({
        headers,
        body: { userId },
      })
      return result.sessions.map((session) => ({
        id: session.id,
        createdAt: session.createdAt.toISOString(),
        expiresAt: session.expiresAt.toISOString(),
      }))
    },
    async revokeUserSession(
      headers: Headers,
      userId: string,
      sessionId: string
    ) {
      await requireAccess(headers, [CAPABILITIES.sessionsRevoke])
      const result = await keyOperation.run(true, () =>
        auth.api.listUserSessions({ headers, body: { userId } })
      )
      const session = result.sessions.find(
        (session) => session.id === sessionId
      )
      if (!session)
        throw new APIError("NOT_FOUND", { code: "SESSION_NOT_FOUND" })
      return auth.api.revokeUserSession({
        headers,
        body: { sessionToken: session.token },
      })
    },
    async listApiKeys(headers: Headers, offset: number, limit: number) {
      await requireAccess(headers, [])
      const result = await keyOperation.run(true, () =>
        auth.api.listApiKeys({ headers, query: pagination(offset, limit) })
      )
      return {
        total: result.total,
        keys: result.apiKeys.map((key) => ({
          id: key.id,
          expiresAt: key.expiresAt?.toISOString() ?? null,
          createdAt: key.createdAt.toISOString(),
          enabled: key.enabled,
        })),
      }
    },
    apiKeysEnabled: Boolean(config.apiKeys),
    signOut(headers: Headers) {
      return mutateSession(AUTH_URLS.signOut, headers, {})
    },
    sessionRefreshInterval: config.session.updateAge,
    getAccess,
    requireAccess,
    async setCapabilities(
      headers: Headers,
      userId: string,
      capabilities: readonly Capability[]
    ) {
      if (!Array.isArray(capabilities) || !capabilities.every(isCapability))
        throw new APIError("BAD_REQUEST", { code: "INVALID_CAPABILITIES" })
      // Grant administration is explicit authority over the complete capability registry.
      await requireAccess(headers, [CAPABILITIES.grantsWrite])
      const context = await auth.$context
      if (!(await context.internalAdapter.findUserById(userId)))
        throw new APIError("NOT_FOUND", { code: "USER_NOT_FOUND" })
      await db.collection<AccessGrant>(ACCESS_GRANTS_COLLECTION).updateOne(
        { userId },
        {
          $set: { capabilities: [...new Set(capabilities)] },
          $setOnInsert: { disabled: false },
        },
        { upsert: true }
      )
    },
    async issueApiKey(headers: Headers, scopes: readonly Capability[]) {
      if (!config.apiKeys)
        throw new APIError("FORBIDDEN", { code: "API_KEYS_NOT_CONFIGURED" })
      if (
        !Array.isArray(scopes) ||
        !scopes.length ||
        !scopes.every((scope) => API_KEY_SCOPES.includes(scope))
      )
        throw new APIError("BAD_REQUEST", { code: "INVALID_SCOPES" })
      const userId = await requireAccess(headers, [
        CAPABILITIES.keysIssue,
        ...scopes,
      ])
      return keyOperation.run(true, () =>
        auth.api.createApiKey({
          body: {
            userId,
            expiresIn: config.apiKeys!.expiresIn,
            permissions: { capability: [...scopes] },
            rateLimitEnabled: true,
            rateLimitMax: config.apiKeys!.rateMax,
            rateLimitTimeWindow: config.apiKeys!.rateWindow,
          },
        })
      )
    },
    async revokeApiKey(headers: Headers, keyId: string) {
      await requireAccess(headers, [CAPABILITIES.keysRevoke])
      // Plugin delete enforces ownership; revoking another user's keys is not exposed.
      return keyOperation.run(true, () =>
        auth.api.deleteApiKey({ headers, body: { keyId } })
      )
    },
    async authorizeApiKey(key: string, scope: Capability) {
      if (
        surface !== "admin" ||
        !config.apiKeys ||
        !API_KEY_SCOPES.includes(scope)
      )
        return { status: "forbidden" } as const
      await client.connect()
      const result = await keyOperation.run(true, () =>
        auth.api.verifyApiKey({
          body: { key, permissions: { capability: [scope] } },
        })
      )
      if (!result.valid || !result.key)
        return { status: "unauthenticated" } as const
      const user = (await (
        await auth.$context
      ).internalAdapter.findUserById(result.key.referenceId)) as {
        id: string
        banned?: boolean
        banExpires?: Date
      } | null
      if (!user || isIdentityBanned(user))
        return { status: "forbidden" } as const
      return resolveAdminAccess(user.id, readGrant, [
        CAPABILITIES.keysIssue,
        scope,
      ])
    },
  }
}
