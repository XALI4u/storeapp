import "server-only"

import { createHash, timingSafeEqual } from "node:crypto"
import { moneyFromMinor } from "@workspace/commerce/money"
import { PaymentReferenceNotFound, type PaymentReader, type PaymentStatus } from "./contracts.ts"
import { isRecord, paymentUuid } from "./lookup.ts"

// Official Payments API, https://docs.moyasar.com/api/payments/02-fetch-payment
const PAYMENT_API = "https://api.moyasar.com/v1/payments/"
const INTENT_API = "https://api.moyasar.com/v1/payment_intents"
type IntentAmount = { amount: number; currency: string; callbackUrl?: string }
const PAYMENT_EVENTS = new Set([
  "payment_paid",
  "payment_failed",
  "payment_captured",
  "payment_voided",
  "payment_expired",
])
const statuses = {
  initiated: "pending",
  authorized: "authorized",
  paid: "captured",
  captured: "captured",
  failed: "failed",
  expired: "failed",
  voided: "failed",
  refunded: "refunded",
  verified: "requires-review",
} as const satisfies Record<string, PaymentStatus>

function minor(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new Error("INVALID_MOYASAR_RESPONSE")
  return String(value)
}

export function createMoyasarSandbox({
  secretKey,
  fetcher = fetch,
}: {
  secretKey: string
  fetcher?: typeof fetch
}) {
  if (!/^sk_test_\S+$/.test(secretKey)) throw new Error("INVALID_MOYASAR_TEST_KEY")
  const authorization = "Basic " + Buffer.from(secretKey + ":").toString("base64")
  async function readIntent(response: Response, expected: IntentAmount) {
    if (!response.ok) throw new Error("MOYASAR_INTENT_FAILED")
    const data: unknown = await response.json()
    if (
      !isRecord(data) || typeof data.id !== "string" || !paymentUuid.test(data.id) ||
      typeof data.client_secret !== "string" || !/^pi_secret_\S+$/.test(data.client_secret) ||
      data.amount !== expected.amount || data.currency !== expected.currency ||
      (expected.callbackUrl !== undefined && data.callback_url !== expected.callbackUrl) ||
      (data.status !== "created" && data.status !== "fulfilled" && data.status !== "canceled")
    ) throw new Error("INVALID_MOYASAR_INTENT")
    const expiresAt = typeof data.expires_at === "string" ? Date.parse(data.expires_at) : NaN
    const expired = Number.isFinite(expiresAt) && expiresAt <= Date.now()
    return {
      id: data.id,
      clientSecret: data.client_secret,
      status: data.status,
      expired,
      open: data.status === "created" && !expired,
    }
  }

  async function fetchIntent(id: string, expected: IntentAmount, cancel = false) {
    if (!paymentUuid.test(id)) throw new Error("INVALID_MOYASAR_INTENT")
    const response = await fetcher(INTENT_API + "/" + id + (cancel ? "/cancel" : ""), {
      ...(cancel && { method: "POST" }),
      headers: { authorization },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    })
    if (cancel && response.status === 400) return fetchIntent(id, expected)
    const intent = await readIntent(response, expected)
    if (intent.id !== id) throw new Error("INVALID_MOYASAR_INTENT")
    return intent
  }

  return {
    reader: createMoyasarReader({ secretKey, fetcher }),
    async createIntent({
      amount, currency, description, callbackUrl,
    }: {
      amount: number
      currency: string
      description: string
      callbackUrl: string
    }) {
      // The provider requires a positive integer of at least 100 minor units.
      if (!Number.isSafeInteger(amount) || amount < 100)
        throw new Error("INVALID_MOYASAR_INTENT_AMOUNT")
      const response = await fetcher(INTENT_API, {
        method: "POST",
        headers: { authorization, "content-type": "application/json" },
        body: JSON.stringify({ amount, currency, description, callback_url: callbackUrl }),
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      })
      const intent = await readIntent(response, { amount, currency, callbackUrl })
      if (!intent.open) throw new Error("INVALID_MOYASAR_INTENT")
      return intent
    },
    fetchIntent,
    async checkoutIntentState(id: string, expected: IntentAmount, cancel: boolean) {
      let intent = await fetchIntent(id, expected)
      if (intent.open && cancel) intent = await fetchIntent(id, expected, true)
      if (intent.status === "fulfilled") return "fulfilled"
      if (intent.status === "canceled" || intent.expired) return "closed"
      return "open"
    },
  }
}

export function readMoyasarSandboxEvent(body: unknown, secret: string) {
  if (!isRecord(body) || typeof body.secret_token !== "string")
    return { kind: "unauthorized" } as const
  const digest = (value: string) => createHash("sha256").update(value).digest()
  if (!timingSafeEqual(digest(body.secret_token), digest(secret)))
    return { kind: "unauthorized" } as const
  if (body.type === "webhook_verification") {
    const code = isRecord(body.data) ? body.data.verification_code : null
    return (typeof code === "string" || typeof code === "number") && /^\d{6}$/.test(String(code))
      ? { kind: "verification", code: String(code) } as const
      : { kind: "invalid" } as const
  }
  if (body.live !== false) return { kind: "ignored" } as const
  if (typeof body.type !== "string" || !PAYMENT_EVENTS.has(body.type))
    return { kind: "ignored" } as const
  if (
    typeof body.id !== "string" || !paymentUuid.test(body.id) ||
    !isRecord(body.data) || typeof body.data.id !== "string" ||
    !paymentUuid.test(body.data.id)
  ) return { kind: "invalid" } as const
  return {
    kind: "payment",
    id: body.id,
    reference: body.data.id,
    expected: body.type === "payment_paid" || body.type === "payment_captured"
      ? "captured" : "failed",
  } as const
}

// Keep the maximum request cost bounded even without Content-Length.
const WEBHOOK_BODY_LIMIT = 64 * 1024

export function createMoyasarWebhook({
  secret, reconcile, verification,
}: {
  secret: string
  reconcile: (event: { id: string; reference: string; expected: "captured" | "failed" }, signal: AbortSignal) => Promise<unknown>
  verification: (code: string) => void
}) {
  return async (request: Request) => {
    const reply = (status: number) => new Response(null, { status })
    if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json")
      return reply(415)
    if (Number(request.headers.get("content-length")) > WEBHOOK_BODY_LIMIT)
      return reply(413)
    if (!request.body) return reply(400)
    const reader = request.body.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    let body: unknown
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > WEBHOOK_BODY_LIMIT) {
          await reader.cancel()
          return reply(413)
        }
        chunks.push(value)
      }
      body = JSON.parse(Buffer.concat(chunks, size).toString("utf8"))
    } catch {
      return reply(400)
    } finally {
      reader.releaseLock()
    }
    const event = readMoyasarSandboxEvent(body, secret)
    if (event.kind === "unauthorized") return reply(401)
    if (event.kind === "invalid") return reply(400)
    if (event.kind === "verification") verification(event.code)
    if (event.kind === "payment") {
      try {
        await reconcile(event, AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]))
      } catch {
        return reply(503)
      }
    }
    return reply(204)
  }
}

export function createMoyasarReader({
  secretKey,
  fetcher = fetch,
}: {
  secretKey: string
  fetcher?: typeof fetch
}): PaymentReader {
  if (!secretKey || /[\s:]/.test(secretKey))
    throw new Error("INVALID_MOYASAR_KEY")
  const authorization =
    "Basic " + Buffer.from(secretKey + ":").toString("base64")
  return {
    id: "moyasar",
    async read(reference, signal = AbortSignal.timeout(10_000)) {
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(reference))
        throw new Error("INVALID_MOYASAR_REFERENCE")
      const response = await fetcher(PAYMENT_API + reference, {
        headers: { authorization },
        redirect: "error",
        cache: "no-store",
        signal,
      })
      if (response.status === 404) throw new PaymentReferenceNotFound()
      if (!response.ok) throw new Error("MOYASAR_LOOKUP_FAILED")
      const data: unknown = await response.json()
      if (
        !data ||
        typeof data !== "object" ||
        !("id" in data) ||
        data.id !== reference ||
        !("status" in data) ||
        typeof data.status !== "string" ||
        !Object.hasOwn(statuses, data.status) ||
        !("amount" in data) ||
        !("captured" in data) ||
        !("refunded" in data) ||
        !("currency" in data)
      )
        throw new Error("INVALID_MOYASAR_RESPONSE")

      const amount = minor(data.amount)
      const captured = minor(data.captured)
      return {
        provider: "moyasar",
        reference,
        status: statuses[data.status as keyof typeof statuses],
        amount: moneyFromMinor(amount, data.currency),
        // The default purchase flow charges in one step and reports "paid".
        // The separate manual capture flow reports "captured" and its actual amount.
        captured: moneyFromMinor(
          data.status === "paid" && captured === "0" ? amount : captured,
          data.currency
        ),
        refunded: moneyFromMinor(minor(data.refunded), data.currency),
      }
    },
  }
}
