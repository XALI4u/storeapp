import "server-only"

import { createHash, createHmac, timingSafeEqual } from "node:crypto"
import type { AddonGateway } from "./gateways.ts"
import { isRecord, paymentUuid } from "./lookup.ts"

export type InstallmentNotice = {
  id: string
  reference: string
  expected: "authorized" | "captured" | "failed"
}

function equalSecret(left: string, right: string) {
  const hash = (value: string) => createHash("sha256").update(value).digest()
  return timingSafeEqual(hash(left), hash(right))
}

function tamaraAuthorization(header: string, secret: string) {
  const match = /^Bearer ([\w-]+)\.([\w-]+)\.([\w-]{43})$/i.exec(header)
  if (!match) return false
  const [, encodedHeader, encodedClaims, signature] = match
  if (!encodedHeader || !encodedClaims || !signature) return false
  const expected = createHmac("sha256", secret)
    .update(encodedHeader + "." + encodedClaims)
    .digest()
  if (!timingSafeEqual(expected, Buffer.from(signature, "base64url")))
    return false
  try {
    const algorithm: unknown = JSON.parse(
      Buffer.from(encodedHeader, "base64url").toString()
    )
    const claims: unknown = JSON.parse(
      Buffer.from(encodedClaims, "base64url").toString()
    )
    const now = Math.floor(Date.now() / 1000)
    return (
      isRecord(algorithm) &&
      algorithm.alg === "HS256" &&
      isRecord(claims) &&
      claims.iss === "Tamara" &&
      Number.isSafeInteger(claims.exp) &&
      Number(claims.exp) > now &&
      Number.isSafeInteger(claims.iat) &&
      Number(claims.iat) <= now
    )
  } catch {
    return false
  }
}

function tabbyNotice(body: Record<string, unknown>): InstallmentNotice | null {
  if (
    body.is_test !== true ||
    typeof body.id !== "string" ||
    !paymentUuid.test(body.id)
  )
    return null
  const status = body.status
  let expected: InstallmentNotice["expected"]
  if (status === "authorized") expected = "authorized"
  else if (status === "closed") expected = "captured"
  else if (status === "expired" || status === "rejected") expected = "failed"
  else return null
  return { id: body.id + ":" + status, reference: body.id, expected }
}

function tamaraNotice(body: Record<string, unknown>): InstallmentNotice | null {
  const reference = body.order_id
  if (typeof reference !== "string" || !paymentUuid.test(reference)) return null
  const kind = body.event_type
  if (kind === "order_captured") {
    const capture = isRecord(body.data) ? body.data.capture_id : null
    if (typeof capture !== "string" || !paymentUuid.test(capture)) return null
    return { id: capture, reference, expected: "captured" }
  }
  if (
    kind === "order_canceled" ||
    kind === "order_declined" ||
    kind === "order_expired"
  )
    return { id: reference + ":" + kind, reference, expected: "failed" }
  return null
}

const webhooks = {
  tabby: {
    authorize: (headers, secret) =>
      equalSecret(headers.get("x-auth-key") ?? "", secret),
    notice: tabbyNotice,
  },
  tamara: {
    authorize: (headers, secret) =>
      tamaraAuthorization(headers.get("authorization") ?? "", secret),
    notice: tamaraNotice,
  },
} satisfies Record<
  AddonGateway,
  {
    authorize(headers: Headers, secret: string): boolean
    notice(body: Record<string, unknown>): InstallmentNotice | null
  }
>

export function createSandboxInstallmentWebhook({
  provider,
  secret,
  reconcile,
}: {
  provider: AddonGateway
  secret: string
  reconcile: (
    notice: InstallmentNotice,
    signal: AbortSignal
  ) => Promise<boolean>
}) {
  if (!secret || /\s/.test(secret))
    throw new Error("INVALID_INSTALLMENT_WEBHOOK_SECRET")
  return async (request: Request) => {
    const reply = (status: number) => new Response(null, { status })
    const webhook = webhooks[provider]
    if (!webhook.authorize(request.headers, secret)) return reply(401)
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
        if (size > 256 * 1024) {
          await reader.cancel().catch(() => {})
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
    if (!isRecord(body)) return reply(400)
    const event = webhook.notice(body)
    if (!event) return reply(200)
    try {
      const matched = await reconcile(
        event,
        AbortSignal.any([request.signal, AbortSignal.timeout(10_000)])
      )
      return reply(matched ? 200 : 503)
    } catch {
      return reply(503)
    }
  }
}
