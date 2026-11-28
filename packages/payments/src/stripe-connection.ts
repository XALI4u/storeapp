import "server-only"

import { MongoServerError, type Db } from "mongodb"
import { currencyScale } from "@workspace/commerce/money"
import type { CredentialVault } from "@workspace/database/credential-vault"
import {
  createStripeCheckoutReader,
  startStripeCheckout,
  startStripeSubscriptionCheckout,
  stripeHeaders,
} from "./hosted-checkout.ts"
import { createStripeReader } from "./stripe.ts"
import {
  createStripeBillingReader,
  readStripeSubscriptionCheckout,
  readStripeSubscriptionRenewal,
  updateStripeSubscriptionRenewal,
} from "./stripe-billing.ts"
import { createStripeSandboxWebhook } from "./stripe-webhook.ts"
import { isRecord, lookup } from "./lookup.ts"

const id = "stripe:test"
type StripeConnection = {
  _id: typeof id
  revision: number
  accountId: string
  currencies: string[]
  apiVersion: string | null
  updatedAt: Date
  sealed: ReturnType<CredentialVault["seal"]>
}
const connections = (db: Db) =>
  db.collection<StripeConnection>("paymentGatewayConnections")
const context = (
  db: Db,
  row: Pick<
    StripeConnection,
    "accountId" | "revision" | "apiVersion" | "currencies"
  >
) => ({
  database: db.databaseName,
  gateway: "stripe",
  environment: "test",
  accountId: row.accountId,
  revision: row.revision,
  options: JSON.stringify([row.apiVersion, row.currencies]),
})

export class StripeConnectionError extends Error {
  readonly code:
    "invalid" | "conflict" | "accountMismatch" | "verificationFailed"
  constructor(code: StripeConnectionError["code"]) {
    super("STRIPE_CONNECTION_" + code)
    this.code = code
  }
}

export async function readStripeConnection(db: Db) {
  return connections(db).findOne<Omit<StripeConnection, "sealed">>(
    { _id: id },
    {
      projection: {
        _id: 1,
        revision: 1,
        accountId: 1,
        currencies: 1,
        apiVersion: 1,
        updatedAt: 1,
      },
    }
  )
}

function credentials(raw: unknown) {
  if (
    !isRecord(raw) ||
    typeof raw.secretKey !== "string" ||
    !/^(?:sk|rk)_test_[A-Za-z0-9_]{1,512}$/.test(raw.secretKey) ||
    typeof raw.webhookSecret !== "string" ||
    !/^whsec_[A-Za-z0-9]{1,512}$/.test(raw.webhookSecret)
  )
    throw new StripeConnectionError("invalid")
  return { secretKey: raw.secretKey, webhookSecret: raw.webhookSecret }
}

export async function saveStripeConnection(
  db: Db,
  vault: CredentialVault,
  input: {
    revision: unknown
    secretKey: unknown
    webhookSecret: unknown
    currencies: unknown
    apiVersion: unknown
  },
  actor: string,
  fetcher = fetch
) {
  if (vault.scope !== "payment") throw new StripeConnectionError("invalid")
  const { revision, secretKey, webhookSecret, currencies, apiVersion } = input
  if (
    typeof revision !== "number" ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    typeof secretKey !== "string" ||
    typeof webhookSecret !== "string" ||
    typeof currencies !== "string" ||
    currencies.length > 1_024 ||
    typeof apiVersion !== "string" ||
    (apiVersion !== "" && !/^\d{4}-\d{2}-\d{2}(?:\.[a-z]+)?$/.test(apiVersion))
  )
    throw new StripeConnectionError("invalid")
  const codes = [
    ...new Set(currencies.split(",").map((code) => code.trim().toUpperCase())),
  ]
  try {
    codes.forEach(currencyScale)
  } catch {
    throw new StripeConnectionError("invalid")
  }
  const current = await connections(db).findOne({ _id: id })
  if ((current?.revision ?? 0) !== revision)
    throw new StripeConnectionError("conflict")
  const previous =
    current && (!secretKey || !webhookSecret)
      ? credentials(vault.open(context(db, current), current.sealed))
      : null
  const candidate = credentials({
    secretKey: secretKey || previous?.secretKey,
    webhookSecret: webhookSecret || previous?.webhookSecret,
  })
  let account: unknown
  try {
    account = await lookup(
      fetcher,
      "https://api.stripe.com/v1/account",
      stripeHeaders({
        secretKey: candidate.secretKey,
        apiVersion: apiVersion || undefined,
      }),
      "STRIPE_ACCOUNT",
      AbortSignal.timeout(10_000)
    )
  } catch {
    throw new StripeConnectionError("verificationFailed")
  }
  if (
    !isRecord(account) ||
    account.object !== "account" ||
    typeof account.id !== "string" ||
    !/^acct_[A-Za-z0-9]+$/.test(account.id)
  )
    throw new StripeConnectionError("verificationFailed")
  if (current && current.accountId !== account.id)
    throw new StripeConnectionError("accountMismatch")
  const row = {
    _id: id,
    accountId: account.id,
    revision: revision + 1,
    currencies: codes,
    apiVersion: apiVersion || null,
    updatedAt: new Date(),
  } as const
  const sealed = vault.seal(context(db, row), candidate)
  try {
    await db.client.withSession((session) =>
      session.withTransaction(async () => {
        const changed = await connections(db).replaceOne(
          { _id: id, revision },
          { ...row, sealed },
          { session, upsert: revision === 0 }
        )
        if (!changed.matchedCount && !changed.upsertedCount)
          throw new StripeConnectionError("conflict")
        await db.collection("paymentConnectionAudit").insertOne(
          {
            gateway: "stripe",
            environment: "test",
            accountId: row.accountId,
            revision: row.revision,
            actor,
            changedAt: row.updatedAt,
          },
          { session }
        )
      })
    )
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000)
      throw new StripeConnectionError("conflict")
    throw error
  }
}

export async function stripeOperations(
  db: Db,
  vault: CredentialVault | null
) {
  const row = await connections(db).findOne({ _id: id })
  if (!row || !vault) return null
  if (vault.scope !== "payment") throw new StripeConnectionError("invalid")
  const open = () => ({
    ...credentials(vault.open(context(db, row), row.sealed)),
    apiVersion: row.apiVersion || undefined,
  })
  return {
    supports: (currency: string) => row.currencies.includes(currency),
    checkout: (input: Parameters<typeof startStripeCheckout>[1]) =>
      startStripeCheckout(open(), input),
    subscribe: (input: Parameters<typeof startStripeSubscriptionCheckout>[1]) =>
      startStripeSubscriptionCheckout(open(), input),
    manage: (input: Parameters<typeof updateStripeSubscriptionRenewal>[1]) =>
      updateStripeSubscriptionRenewal(open(), input),
    checkoutReader: () => createStripeCheckoutReader(open()),
    intentReader: () => createStripeReader(open()),
    billingReader: () => createStripeBillingReader(open()),
    subscriptionRenewal: (
      input: Parameters<typeof readStripeSubscriptionRenewal>[1],
      signal: AbortSignal
    ) => readStripeSubscriptionRenewal(open(), input, signal),
    subscriptionCheckout: (
      input: Parameters<typeof readStripeSubscriptionCheckout>[1],
      signal: AbortSignal
    ) => readStripeSubscriptionCheckout(open(), input, signal),
    webhook: (
      handlers: Omit<Parameters<typeof createStripeSandboxWebhook>[0], "secret">
    ) =>
      createStripeSandboxWebhook({ ...handlers, secret: open().webhookSecret }),
  }
}
