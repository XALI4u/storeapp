// A capability identifier is a versioned application contract, not a user role.
export const ADMIN_ACCESS = "admin:access"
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
  readGrant: (userId: string) => Promise<AccessGrant | null>
): Promise<AdminAccess> {
  if (!userId) return { status: "unauthenticated" }
  const grant = await readGrant(userId)
  if (
    !grant ||
    grant.userId !== userId ||
    grant.disabled !== false ||
    !Array.isArray(grant.capabilities) ||
    !grant.capabilities.includes(ADMIN_ACCESS)
  )
    return { status: "forbidden" }
  return { status: "authorized", userId }
}
