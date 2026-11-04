import "server-only"
import type { BetterAuthPlugin } from "better-auth"
import { admin, username, lastLoginMethod } from "better-auth/plugins"
import { createAccessControl } from "better-auth/plugins/access"
import { apiKey } from "@better-auth/api-key"
import { i18n, locales } from "@better-auth/i18n"
import type { AuthConfig } from "./config.ts"
import { AuthConfigurationError } from "./config.ts"
import { CAPABILITIES, type Capability } from "./access.ts"

// The plugin ACL permits only this protocol subset; the service hook requires
// current accessGrants for every route, independently of persisted user.role.
const statements = {
  user: ["get", "list", "ban"],
  session: ["list", "revoke"],
} as const
const ac = createAccessControl(statements)
const protocolRole = ac.newRole(statements)
export const ADMIN_OPERATIONS: Readonly<Record<string, Capability>> = {
  "/admin/get-user": CAPABILITIES.usersRead,
  "/admin/list-users": CAPABILITIES.usersRead,
  "/admin/ban-user": CAPABILITIES.usersBan,
  "/admin/unban-user": CAPABILITIES.usersBan,
  "/admin/list-user-sessions": CAPABILITIES.sessionsRead,
  "/admin/revoke-user-session": CAPABILITIES.sessionsRevoke,
  "/admin/revoke-user-sessions": CAPABILITIES.sessionsRevoke,
}

type LocalizationPlugin = { id: "i18n" } & Pick<BetterAuthPlugin, "hooks">
export function identityPlugins(config: AuthConfig) {
  if (
    config.apiKeys &&
    (["expiresIn", "rateWindow", "rateMax"] as const).some(
      (key) =>
        !Number.isSafeInteger(config.apiKeys![key]) || config.apiKeys![key] <= 0
    )
  )
    throw new AuthConfigurationError("apiKeys")
  const localization = config.localization
  if (
    localization &&
    (!localization.locales.includes(localization.defaultLocale) ||
      !localization.cookieName ||
      localization.locales.some((locale) => !Object.hasOwn(locales, locale)))
  )
    throw new AuthConfigurationError("localization")
  return [
    username(),
    admin({
      ac,
      roles: { user: protocolRole, admin: protocolRole },
      defaultRole: "user",
      adminRoles: [],
    }),
    lastLoginMethod({
      cookieName: `${config.cookiePrefix}.last-login-method`,
      maxAge: config.session.expiresIn,
      storeInDatabase: false,
      customResolveMethod: (ctx) =>
        ctx.path === "/sign-in/username" ? "username" : null,
    }),
    apiKey({
      disableKeyHashing: false,
      enableSessionForAPIKeys: false,
      permissions: { defaultPermissions: {} },
      ...(config.apiKeys
        ? {
            // 1.7.16 accepts default/endpoint expiry in seconds, bounds in days.
            keyExpiration: {
              defaultExpiresIn: config.apiKeys.expiresIn,
              minExpiresIn: config.apiKeys.expiresIn / 86400,
              maxExpiresIn: config.apiKeys.expiresIn / 86400,
            },
            rateLimit: {
              enabled: true,
              timeWindow: config.apiKeys.rateWindow,
              maxRequests: config.apiKeys.rateMax,
            },
          }
        : {}),
    }),
    ...(localization
      ? [
          i18n({
            translations: Object.fromEntries(
              localization.locales.map((locale) => [
                locale,
                locales[locale as keyof typeof locales],
              ])
            ),
            defaultLocale: localization.defaultLocale,
            detection: ["cookie", "header"],
            localeCookie: localization.cookieName,
          }) as LocalizationPlugin,
        ]
      : []),
  ] as const
}
