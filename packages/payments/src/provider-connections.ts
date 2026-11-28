import "server-only"
import type { Db } from "mongodb"
import {
  type ConnectionDraft,
  type ConnectionFields,
  createConnectionStore,
  ProviderConnectionError,
  stringField,
} from "@workspace/database/connections"
import type { CredentialVault } from "@workspace/database/credential-vault"
import { paymentUuid } from "./lookup.ts"
import { createTamaraReader } from "./tamara.ts"

export const providerFields = {
  moyasar: {
    legacyRecordId: "moyasar",
    verify: verifyMoyasar,
    secrets: ["secretKey", "publishableKey", "webhookSecret"],
    options: [
      "stcPay",
      "applePay",
      "applePayOrigin",
      "applePayCountry",
      "applePayLabel",
    ],
  },
  tabby: {
    legacyRecordId: "tabby",
    verify: verifyTabby,
    secrets: ["secretKey", "webhookSecret"],
    options: ["region", "merchantCode", "market", "immediateCapture"],
  },
  tamara: {
    legacyRecordId: "tamara",
    verify: verifyTamara,
    secrets: ["apiToken", "notificationToken"],
    options: ["market", "autoCapture"],
  },
} as const satisfies Record<
  string,
  ConnectionFields & {
    verify: (draft: ConnectionDraft, fetcher: typeof fetch) => Promise<void>
  }
>
export type ConnectedProvider = keyof typeof providerFields
const store = createConnectionStore("payment", providerFields)
export const {
  vault: paymentVault,
  isConnectedProvider,
  providerConnectionStatus,
  readProviderConnection,
} = store

const validSecret = (value: string | undefined): value is string =>
  !!value && /^[!-~]+$/.test(value)
const validToggle = (value: string | undefined) =>
  value === "" || value === "on"
const market = /^[A-Z]{2}:[A-Z]{3}$/
const verificationTimeoutMs = 10_000

async function probe(
  url: string,
  authorization: string,
  fetcher: typeof fetch
) {
  const response = await fetcher(url, {
    headers: { authorization },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(verificationTimeoutMs),
  })
  await response.body?.cancel()
  if (!response.ok) throw new ProviderConnectionError("verificationFailed")
}

async function verifyMoyasar(
  { secrets, options, previousSecrets }: ConnectionDraft,
  fetcher: typeof fetch
) {
  if (
    previousSecrets &&
    previousSecrets.publishableKey !== secrets.publishableKey
  ) {
    options.stcPay = ""
    options.applePay = ""
  }
  const origin = URL.parse(options.applePayOrigin ?? "")
  if (
    !/^sk_test_\S+$/.test(secrets.secretKey ?? "") ||
    !/^pk_test_\S+$/.test(secrets.publishableKey ?? "") ||
    !validSecret(secrets.webhookSecret) ||
    secrets.webhookSecret.length < 32 ||
    !validToggle(options.stcPay) ||
    !validToggle(options.applePay) ||
    (options.applePay &&
      (origin?.protocol !== "https:" ||
        origin.origin !== options.applePayOrigin ||
        !/^[A-Z]{2}$/.test(options.applePayCountry ?? "") ||
        !options.applePayLabel))
  )
    throw new ProviderConnectionError("invalid")
  await probe(
    "https://api.moyasar.com/v1/payments?per=1",
    "Basic " + Buffer.from(secrets.secretKey + ":").toString("base64"),
    fetcher
  )
}

async function verifyTabby(
  { secrets, options, previousSecrets, previousOptions }: ConnectionDraft,
  fetcher: typeof fetch
) {
  if (
    previousSecrets &&
    (previousSecrets.secretKey !== secrets.secretKey ||
      previousOptions?.merchantCode !== options.merchantCode ||
      previousOptions?.region !== options.region)
  )
    options.immediateCapture = ""
  if (
    !/^sk_test_\S+$/.test(secrets.secretKey ?? "") ||
    !validSecret(secrets.webhookSecret) ||
    (options.region !== "sa" && options.region !== "global") ||
    !/^[A-Za-z0-9_-]+$/.test(options.merchantCode ?? "") ||
    !market.test(options.market ?? "") ||
    !validToggle(options.immediateCapture)
  )
    throw new ProviderConnectionError("invalid")
  await probe(
    `https://api.tabby.${options.region === "sa" ? "sa" : "ai"}/api/v2/payments?limit=1`,
    "Bearer " + secrets.secretKey,
    fetcher
  )
}

async function verifyTamara(
  {
    secrets,
    options,
    input,
    previousOptions,
    previousSecrets,
  }: ConnectionDraft,
  fetcher: typeof fetch
) {
  if (
    !validSecret(secrets.apiToken) ||
    !validSecret(secrets.notificationToken) ||
    !market.test(options.market ?? "") ||
    !validToggle(options.autoCapture)
  )
    throw new ProviderConnectionError("invalid")
  if (
    !options.autoCapture ||
    (previousOptions?.autoCapture &&
      previousSecrets?.apiToken === secrets.apiToken &&
      previousOptions.market === options.market)
  )
    return
  const reference = stringField(input.verificationReference ?? "", 36)
  if (!paymentUuid.test(reference)) throw new ProviderConnectionError("invalid")
  const reader = createTamaraReader({
    apiToken: secrets.apiToken,
    environment: "sandbox",
    fetcher,
  })
  const observation = await reader.read(
    reference,
    AbortSignal.timeout(verificationTimeoutMs)
  )
  if (
    observation.status !== "captured" ||
    observation.amount.minor !== observation.captured.minor ||
    observation.amount.currency !== options.market?.split(":")[1]
  )
    throw new ProviderConnectionError("verificationFailed")
}

export function saveProviderConnection(
  db: Db,
  vault: CredentialVault,
  provider: ConnectedProvider,
  revision: unknown,
  input: unknown,
  actor: string,
  fetcher = fetch
) {
  return store.saveProviderConnection(
    db,
    vault,
    provider,
    revision,
    input,
    actor,
    (draft) => providerFields[provider].verify(draft, fetcher)
  )
}
