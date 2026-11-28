import "server-only"

import type { Db } from "mongodb"
import type { AddonGateway } from "./gateways.ts"
import type { CredentialVault } from "@workspace/database/credential-vault"
import { readProviderConnection } from "./provider-connections.ts"
import {
  startTabbyCheckout,
  startTamaraCheckout,
  type HostedInput,
} from "./hosted-checkout.ts"
import {
  tabbyCurrencies,
  createTabbyReader,
  createTabbySandboxCapture,
} from "./tabby.ts"
import { createTamaraReader } from "./tamara.ts"

type Vault = CredentialVault | null

const providers = {
  async tabby(db: Db, vault: Vault) {
    const account = await readProviderConnection(db, vault, "tabby")
    if (!account || (account.region !== "sa" && account.region !== "global"))
      return null
    const { secretKey, region, merchantCode } = account
    const capture =
      account.immediateCapture === "on"
        ? createTabbySandboxCapture({ secretKey, region })
        : null
    return {
      market: account.market,
      currencies: tabbyCurrencies,
      canStart: Boolean(capture),
      start: (input: HostedInput) =>
        startTabbyCheckout({ secretKey, region, merchantCode }, input),
      secret: account.webhookSecret,
      reader: createTabbyReader({ secretKey, region, sandboxOnly: true }),
      capture,
    }
  },
  async tamara(db: Db, vault: Vault) {
    const account = await readProviderConnection(db, vault, "tamara")
    if (!account) return null
    return {
      market: account.market,
      currencies: ["SAR", "AED", "KWD", "BHD", "OMR"],
      canStart: account.autoCapture === "on",
      start: (input: HostedInput) =>
        startTamaraCheckout(account.apiToken, input),
      secret: account.notificationToken,
      reader: createTamaraReader({
        apiToken: account.apiToken,
        environment: "sandbox",
      }),
      capture: null,
    }
  },
} satisfies Record<AddonGateway, (db: Db, vault: Vault) => Promise<unknown>>

export function installmentRuntime(
  db: Db,
  vault: Vault,
  provider: AddonGateway
) {
  return providers[provider](db, vault)
}

export async function installmentCheckout(
  db: Db,
  vault: Vault,
  provider: AddonGateway,
  country: string,
  currency: string
) {
  const runtime = await installmentRuntime(db, vault, provider)
  return runtime?.canStart &&
    runtime.market === country + ":" + currency &&
    runtime.currencies.includes(currency)
    ? runtime.start
    : null
}
