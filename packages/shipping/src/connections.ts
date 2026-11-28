import "server-only"

import type { Db } from "mongodb"
import {
  createConnectionStore,
  ProviderConnectionError,
} from "@workspace/database/connections"
import type { CredentialVault } from "@workspace/database/credential-vault"
import { isOtoToken } from "./oto-auth.ts"
import { createOtoSandboxShipments } from "./oto-shipments.ts"

export const shippingFields = {
  oto: {
    legacyRecordId: "oto",
    secrets: ["refreshToken", "webhookSecretKey", "webhookAuthorizationKey"],
    optionalSecrets: ["webhookSecretKey", "webhookAuthorizationKey"],
    options: [],
  },
} as const

const store = createConnectionStore("shipping", shippingFields)
export const { vault: shippingVault, providerConnectionStatus, readProviderConnection } = store

export function saveOtoConnection(
  db: Db,
  vault: CredentialVault,
  revision: unknown,
  input: unknown,
  actor: string,
  timeoutMs: number,
  fetcher = fetch
) {
  return store.saveProviderConnection(
    db,
    vault,
    "oto",
    revision,
    input,
    actor,
    async ({ secrets }) => {
      const { refreshToken, webhookSecretKey, webhookAuthorizationKey } =
        secrets
      if (
        !isOtoToken(refreshToken) ||
        ((webhookSecretKey || webhookAuthorizationKey) &&
          !(
            isOtoToken(webhookSecretKey) &&
            webhookSecretKey.length <= 255 &&
            isOtoToken(webhookAuthorizationKey) &&
            webhookAuthorizationKey.length <= 255
          ))
      )
        throw new ProviderConnectionError("invalid")
      await createOtoSandboxShipments({
        refreshToken,
        timeoutMs,
        fetcher,
      }).verifyConnection()
    }
  )
}
