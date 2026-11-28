import "server-only"

import {
  createPrivateKey,
  createPublicKey,
  randomUUID,
  sign,
  verify,
} from "node:crypto"
import { MongoServerError, type Db } from "mongodb"

const adminScope = "/api/payments/internal/admin"
const jobsScope = "/api/payments/internal/reconcile"
const requestLimit = 8 * 1024
const clockWindowMs = 60_000
const idPattern = /^[a-f0-9-]{36}$/
type Env = Readonly<Record<string, string | undefined>>
type AdminCommand =
  | {
      operation: "configure-provider"
      actor: string
      revision: number
      provider: "moyasar" | "tabby" | "tamara"
      fields: Record<string, string>
    }
  | {
      operation: "configure-stripe"
      actor: string
      revision: number
      secretKey: string
      webhookSecret: string
      currencies: string
      apiVersion: string
    }
  | {
      operation: "manage-stripe"
      actor: string
      id: string
      change: "pause" | "resume" | "cancel"
    }
type AdminResult =
  | "saved"
  | "invalid"
  | "conflict"
  | "accountMismatch"
  | "verificationFailed"
  | "unavailable"

const signed = (scope: string, at: string, nonce: string, body: string) =>
  Buffer.from(
    JSON.stringify(["storeapp-payment-admin", scope, at, nonce, body])
  )
const nonces = (db: Db) =>
  db.collection<{ _id: string; expiresAt: Date }>("paymentAdminNonces")

export function initializePaymentAdmin(db: Db) {
  return nonces(db).createIndex(
    { expiresAt: 1 },
    { expireAfterSeconds: 0, name: "payment_admin_nonce_expiry" }
  )
}

export async function requestPaymentAdmin(
  env: Env,
  command: AdminCommand,
  fetcher = fetch
): Promise<AdminResult> {
  const result = await requestSignedPayment(
    env,
    adminScope,
    env.PAYMENT_ADMIN_PRIVATE_KEY,
    command,
    env.NODE_ENV === "development",
    AbortSignal.timeout(paymentServiceRequestTimeoutMs),
    fetcher
  )
  switch (result) {
    case "saved":
    case "invalid":
    case "conflict":
    case "accountMismatch":
    case "verificationFailed":
      return result
    default:
      return "unavailable"
  }
}

export const paymentServiceRequestTimeoutMs = 25_000

export async function requestPaymentReconciliation(
  env: Env,
  input: {
    database: string
    limit: number
    lookbackMinutes: number
    timeoutMs: number
  },
  signal: AbortSignal,
  fetcher = fetch
) {
  const result = await requestSignedPayment(
    env,
    jobsScope,
    env.PAYMENT_JOBS_PRIVATE_KEY,
    input,
    env.COMMERCE_JOBS_ENVIRONMENT === "sandbox",
    signal,
    fetcher
  )
  if (
    !result ||
    typeof result !== "object" ||
    !("failed" in result) ||
    typeof result.failed !== "number" ||
    !Number.isSafeInteger(result.failed) ||
    result.failed < 0
  )
    throw new Error("PAYMENT_RECONCILIATION_UNAVAILABLE")
  return { failed: result.failed }
}

export const requestStripeReconciliation = requestPaymentReconciliation

async function requestSignedPayment(
  env: Env,
  scope: string,
  privateKey: string | undefined,
  command: unknown,
  allowLoopback: boolean,
  signal: AbortSignal,
  fetcher: typeof fetch
): Promise<unknown> {
  if (!privateKey) return null
  const origin = URL.parse(env.STOREFRONT_URL ?? "")
  if (
    !origin ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash ||
    (origin.protocol !== "https:" &&
      !(
        allowLoopback &&
        origin.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)
      ))
  )
    return null
  const key = createPrivateKey({
    key: Buffer.from(privateKey, "base64url"),
    format: "der",
    type: "pkcs8",
  })
  if (key.asymmetricKeyType !== "ed25519") return null
  const at = String(Date.now())
  const nonce = randomUUID()
  const body = JSON.stringify(command)
  if (Buffer.byteLength(body) > requestLimit) return "invalid"
  const signature = sign(null, signed(scope, at, nonce, body), key).toString(
    "base64url"
  )
  const response = await fetcher(new URL(scope, origin), {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal,
    headers: {
      "content-type": "application/json",
      "x-payment-timestamp": at,
      "x-payment-nonce": nonce,
      "x-payment-signature": signature,
    },
    body,
  })
  return response.ok ? (response.json() as Promise<unknown>) : null
}

export function authorizePaymentAdmin(db: Db, request: Request, env: Env) {
  return authorizePaymentRequest(
    db,
    request,
    adminScope,
    env.PAYMENT_ADMIN_PUBLIC_KEY
  )
}

export function authorizePaymentJobs(db: Db, request: Request, env: Env) {
  return authorizePaymentRequest(
    db,
    request,
    jobsScope,
    env.PAYMENT_JOBS_PUBLIC_KEY
  )
}

async function authorizePaymentRequest(
  db: Db,
  request: Request,
  scope: string,
  publicKey: string | undefined
): Promise<unknown> {
  const at = request.headers.get("x-payment-timestamp") ?? ""
  const nonce = request.headers.get("x-payment-nonce") ?? ""
  const signature = request.headers.get("x-payment-signature") ?? ""
  if (
    !publicKey ||
    !/^\d{13}$/.test(at) ||
    Math.abs(Date.now() - Number(at)) > clockWindowMs ||
    !idPattern.test(nonce) ||
    !/^[A-Za-z0-9_-]{86}$/.test(signature) ||
    !request.body
  )
    return null
  const reader = request.body.getReader()
  const buffers: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > requestLimit) {
        void reader.cancel().catch(() => {})
        return null
      }
      buffers.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const body = Buffer.concat(buffers).toString("utf8")
  const key = createPublicKey({
    key: Buffer.from(publicKey, "base64url"),
    format: "der",
    type: "spki",
  })
  if (
    key.asymmetricKeyType !== "ed25519" ||
    !verify(
      null,
      signed(scope, at, nonce, body),
      key,
      Buffer.from(signature, "base64url")
    ) ||
    Math.abs(Date.now() - Number(at)) > clockWindowMs
  )
    return null
  try {
    await nonces(db).insertOne({
      _id: nonce,
      expiresAt: new Date(Number(at) + clockWindowMs + 1_000),
    })
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) return null
    throw error
  }
  return JSON.parse(body) as unknown
}
