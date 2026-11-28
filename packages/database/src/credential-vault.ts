import "server-only"

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"
import { isRecord } from "./record.ts"

export type GatewayVaultContext = Readonly<{
  database: string
  gateway: string
  environment: string
  accountId: string
  revision: number
  options: string
}>
type SealedCredentials = {
  version: 1
  keyId: string
  iv: string
  ciphertext: string
  tag: string
}

function decode(value: unknown, length?: number) {
  if (typeof value !== "string") throw new Error("INVALID_VAULT_ENCODING")
  const decoded = Buffer.from(value, "base64url")
  if (
    decoded.toString("base64url") !== value ||
    (length !== undefined && decoded.length !== length)
  )
    throw new Error("INVALID_VAULT_ENCODING")
  return decoded
}

export function credentialVault(
  env: Readonly<Record<string, string | undefined>>,
  scope: string
) {
  const value = env[scope.toUpperCase() + "_VAULT_KEYS"]
  const activeId = env[scope.toUpperCase() + "_VAULT_ACTIVE_KEY"]
  if (!value || !activeId) return null
  const raw: unknown = JSON.parse(value)
  if (!isRecord(raw)) throw new Error("INVALID_VAULT_CONFIGURATION")
  const keys = new Map(
    Object.entries(raw).map(([id, key]) => {
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id))
        throw new Error("INVALID_VAULT_KEY_ID")
      return [id, decode(key, 32)] as const
    })
  )
  const active = keys.get(activeId)
  if (!active) throw new Error("INVALID_ACTIVE_VAULT_KEY")
  const aad = (context: GatewayVaultContext) =>
    Buffer.from(
      JSON.stringify([
        `storeapp.${scope}-credentials`,
        1,
        context.database,
        context.gateway,
        context.environment,
        context.accountId,
        context.revision,
        context.options,
      ])
    )
  return {
    scope,
    seal(
      context: GatewayVaultContext,
      credentials: Record<string, string>
    ): SealedCredentials {
      const iv = randomBytes(12)
      const cipher = createCipheriv("aes-256-gcm", active, iv, {
        authTagLength: 16,
      })
      cipher.setAAD(aad(context))
      const ciphertext = Buffer.concat([
        cipher.update(JSON.stringify(credentials), "utf8"),
        cipher.final(),
      ])
      return {
        version: 1,
        keyId: activeId,
        iv: iv.toString("base64url"),
        tag: cipher.getAuthTag().toString("base64url"),
        ciphertext: ciphertext.toString("base64url"),
      }
    },
    open(context: GatewayVaultContext, sealed: SealedCredentials): unknown {
      const key = keys.get(sealed.keyId)
      if (sealed.version !== 1 || !key) throw new Error("UNKNOWN_VAULT_KEY")
      const decipher = createDecipheriv(
        "aes-256-gcm",
        key,
        decode(sealed.iv, 12),
        { authTagLength: 16 }
      )
      decipher.setAAD(aad(context))
      decipher.setAuthTag(decode(sealed.tag, 16))
      const data = Buffer.concat([
        decipher.update(decode(sealed.ciphertext)),
        decipher.final(),
      ])
      return JSON.parse(data.toString("utf8")) as unknown
    },
  }
}

export type CredentialVault = NonNullable<ReturnType<typeof credentialVault>>
