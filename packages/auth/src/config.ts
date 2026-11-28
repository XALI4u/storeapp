import {
  readDatabaseConfig,
  type DatabaseConfig,
} from "@workspace/database/config"

export type AuthConfig = {
  database: DatabaseConfig
  origin: string
  secret: string
  cookiePrefix: string
  session: { expiresIn: number; updateAge: number }
  password: { minLength: number; maxLength: number }
  localization?: {
    locales: readonly string[]
    defaultLocale: string
    cookieName: string
  }
  apiKeys?: { expiresIn: number; rateWindow: number; rateMax: number }
  rateLimit: {
    window: number
    max: number
    signInWindow: number
    signInMax: number
    trustedIpHeader?: string
  }
}

export class AuthConfigurationError extends Error {
  readonly field: string
  constructor(field: string) {
    super(`Invalid authentication configuration: ${field}`)
    this.name = "AuthConfigurationError"
    this.field = field
  }
}

export function readAuthConfig(
  env: Readonly<Record<string, string | undefined>>,
  {
    originKey,
    cookiePrefix,
    usage = "http-server",
  }: {
    originKey: string
    cookiePrefix: string
    usage?: "http-server" | "setup-issuer"
  }
): AuthConfig {
  function required(key: string) {
    const value = env[key]
    if (!value?.trim()) throw new AuthConfigurationError(key)
    return value
  }
  function integer(key: string) {
    const raw = required(key)
    if (!/^\d+$/.test(raw)) throw new AuthConfigurationError(key)
    const value = Number(raw)
    if (!Number.isSafeInteger(value) || value <= 0)
      throw new AuthConfigurationError(key)
    return value
  }

  let origin: URL
  try {
    origin = new URL(required(originKey))
  } catch {
    throw new AuthConfigurationError(originKey)
  }
  // A local Next.js production build can use the same loopback services as dev.
  // Deployment and setup-token issuance still use the production origin policy.
  const localHttpPreview =
    usage === "http-server" &&
    env.VERCEL !== "1" &&
    !env.CI &&
    origin.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) &&
    /^mongodb:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(
      env.MONGODB_URI ?? ""
    )
  const requiresProductionIngress =
    env.NODE_ENV === "production" && !localHttpPreview
  if (
    !["https:", "http:"].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.search ||
    origin.hash ||
    origin.pathname !== "/" ||
    (requiresProductionIngress && origin.protocol !== "https:")
  )
    throw new AuthConfigurationError(originKey)

  const secret = required("AUTH_SECRET")
  // Better Auth requires at least 32 characters; this is its documented contract.
  if (secret.length < 32) throw new AuthConfigurationError("AUTH_SECRET")
  const expiresIn = integer("AUTH_SESSION_EXPIRES_IN_SECONDS")
  const updateAge = integer("AUTH_SESSION_UPDATE_AGE_SECONDS")
  if (updateAge >= expiresIn)
    throw new AuthConfigurationError("AUTH_SESSION_UPDATE_AGE_SECONDS")
  const minLength = integer("AUTH_PASSWORD_MIN_LENGTH")
  const maxLength = integer("AUTH_PASSWORD_MAX_LENGTH")
  if (minLength > maxLength)
    throw new AuthConfigurationError("AUTH_PASSWORD_MAX_LENGTH")
  const trustedIpHeader = env.AUTH_TRUSTED_IP_HEADER?.trim().toLowerCase()
  // An operator issuing a token handles no visitor requests or forwarded IPs.
  if (usage === "http-server" && requiresProductionIngress && !trustedIpHeader)
    throw new AuthConfigurationError("AUTH_TRUSTED_IP_HEADER")
  if (trustedIpHeader && !/^[a-z0-9-]+$/.test(trustedIpHeader))
    throw new AuthConfigurationError("AUTH_TRUSTED_IP_HEADER")

  const keyPolicyFields = [
    "AUTH_API_KEY_EXPIRES_IN_SECONDS",
    "AUTH_API_KEY_RATE_WINDOW_MS",
    "AUTH_API_KEY_RATE_MAX",
  ] as const
  const hasKeyPolicy = keyPolicyFields.some((key) => env[key] !== undefined)
  if (hasKeyPolicy) for (const key of keyPolicyFields) integer(key)

  return {
    database: readDatabaseConfig(env),
    apiKeys: !hasKeyPolicy
      ? undefined
      : {
          expiresIn: integer("AUTH_API_KEY_EXPIRES_IN_SECONDS"),
          rateWindow: integer("AUTH_API_KEY_RATE_WINDOW_MS"),
          rateMax: integer("AUTH_API_KEY_RATE_MAX"),
        },
    origin: origin.origin,
    secret,
    cookiePrefix,
    session: { expiresIn, updateAge },
    password: { minLength, maxLength },
    rateLimit: {
      window: integer("AUTH_RATE_LIMIT_WINDOW_SECONDS"),
      max: integer("AUTH_RATE_LIMIT_MAX_REQUESTS"),
      signInWindow: integer("AUTH_SIGN_IN_WINDOW_SECONDS"),
      signInMax: integer("AUTH_SIGN_IN_MAX_REQUESTS"),
      trustedIpHeader,
    },
  }
}
