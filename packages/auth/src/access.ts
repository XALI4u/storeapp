// A capability identifier is a versioned application contract, not a user role.
export const ADMIN_ACCESS = "admin:access"
export const CAPABILITIES = {
  access: ADMIN_ACCESS,
  usersRead: "users:read",
  usersBan: "users:ban",
  sessionsRead: "sessions:read",
  sessionsRevoke: "sessions:revoke",
  grantsWrite: "grants:write",
  keysIssue: "api-keys:issue",
  keysRevoke: "api-keys:revoke",
  marketsRead: "markets:read",
  marketsWrite: "markets:write",
  ordersRead: "orders:read",
  paymentsRead: "payments:read",
  paymentsWrite: "payments:write",
  shippingRead: "shipping:read",
  shippingWrite: "shipping:write",
  pricingRead: "pricing:read",
  pricingWrite: "pricing:write",
  offersRead: "offers:read",
  offersWrite: "offers:write",
  offersPublish: "offers:publish",
  offersDelete: "offers:delete",
  catalogRead: "catalog:read",
  catalogWrite: "catalog:write",
  catalogPublish: "catalog:publish",
  catalogDelete: "catalog:delete",
  categoriesRead: "categories:read",
  categoriesWrite: "categories:write",
  categoriesPublish: "categories:publish",
  categoriesDelete: "categories:delete",
} as const
export type Capability = (typeof CAPABILITIES)[keyof typeof CAPABILITIES]
export const OWNER_CAPABILITIES: Capability[] = Object.values(CAPABILITIES)
// Version-one integrations may read users only; identity mutation is not delegable.
export const API_KEY_SCOPES: readonly Capability[] = [CAPABILITIES.usersRead]
export function isCapability(value: unknown): value is Capability {
  return (
    typeof value === "string" &&
    OWNER_CAPABILITIES.includes(value as Capability)
  )
}
export function isIdentityBanned(user: {
  banned?: unknown
  banExpires?: unknown
  [key: string]: unknown
}) {
  if (user.banned !== true) return false
  // Malformed expiry cannot turn a ban into permission.
  return !(
    user.banExpires instanceof Date && user.banExpires.getTime() <= Date.now()
  )
}
export const ACCESS_GRANTS_COLLECTION = "accessGrants"

export type AccessGrant = {
  userId: string
  capabilities: string[]
  disabled: boolean
}

export type AdminAccess =
  | { status: "unauthenticated" }
  | { status: "forbidden" }
  | { status: "authorized"; userId: string }

/** No retained state: every invocation reads the current authoritative grant. */
export async function resolveAdminAccess(
  userId: string | null,
  readGrant: (userId: string) => Promise<AccessGrant | null>,
  required: readonly Capability[] = [ADMIN_ACCESS]
): Promise<AdminAccess> {
  if (!userId) return { status: "unauthenticated" }
  const grant = await readGrant(userId)
  if (
    !grant ||
    grant.userId !== userId ||
    grant.disabled !== false ||
    !Array.isArray(grant.capabilities) ||
    !grant.capabilities.includes(ADMIN_ACCESS) ||
    !required.every(
      (capability) =>
        isCapability(capability) && grant.capabilities.includes(capability)
    )
  )
    return { status: "forbidden" }
  return { status: "authorized", userId }
}
