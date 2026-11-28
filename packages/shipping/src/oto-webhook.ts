import "server-only"

import { createHash, createHmac, timingSafeEqual } from "node:crypto"

type EventIdentity = { id: string; reference: string; at: Date }
export type OtoShipmentEvent = EventIdentity &
  (
    | { kind: "orderStatus"; status: string }
    | { kind: "shipmentError"; code: string; message?: string }
  )

// OTO's v2 examples use milliseconds since epoch and canonical base64 HMAC.
// https://help.tryoto.com/en/support/solutions/articles/150000213819-webhook
const timestampPattern = /^[1-9]\d{12}$/
const signaturePattern = /^[A-Za-z0-9+/]{43}=$/
const eventCodePattern = /^[A-Za-z0-9_-]{1,128}$/
// Bound ingress memory independently of Content-Length.
const maxBodyBytes = 64 * 1024

function digest(value: string) {
  return createHash("sha256").update(value).digest()
}

export function createOtoShipmentWebhook({
  secretKey,
  authorizationKey,
  record,
}: {
  secretKey: string
  authorizationKey: string
  record: (event: OtoShipmentEvent) => Promise<void>
}) {
  if (
    ![secretKey, authorizationKey].every(
      (key) => key.length > 0 && key.length <= 255 && key.trim() === key
    )
  )
    throw new Error("INVALID_OTO_WEBHOOK_CONFIGURATION")
  const authorization = digest(authorizationKey)

  return async (request: Request) => {
    const reply = (status: number) => new Response(null, { status })
    if (
      !timingSafeEqual(
        digest(request.headers.get("authorization") ?? ""),
        authorization
      )
    )
      return reply(401)
    if (!request.body) return reply(400)

    const reader = request.body.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    let body: Record<string, unknown>
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > maxBodyBytes) {
          await reader.cancel().catch(() => {})
          return reply(413)
        }
        chunks.push(value)
      }
      const parsed: unknown = JSON.parse(
        Buffer.concat(chunks, size).toString("utf8")
      )
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        return reply(400)
      body = parsed as Record<string, unknown>
    } catch {
      return reply(400)
    } finally {
      reader.releaseLock()
    }

    const { orderId, timestamp, signature, status, errorCode } = body
    const isError = errorCode !== undefined
    const code = isError ? errorCode : status
    if (
      typeof orderId !== "string" ||
      !eventCodePattern.test(orderId) ||
      typeof timestamp !== "string" ||
      !timestampPattern.test(timestamp) ||
      typeof signature !== "string" ||
      !signaturePattern.test(signature) ||
      typeof code !== "string" ||
      !eventCodePattern.test(code) ||
      (isError && status !== undefined)
    )
      return reply(400)

    const signatureInput = `${orderId}:${code}:${timestamp}`
    const expected = createHmac("sha256", secretKey)
      .update(signatureInput)
      .digest()
    if (!timingSafeEqual(expected, Buffer.from(signature, "base64")))
      return reply(401)

    const kind = isError ? "shipmentError" : "orderStatus"
    const event = {
      id: digest(`${kind}:${signatureInput}`).toString("hex"),
      reference: orderId,
      at: new Date(Number(timestamp)),
    }
    // Authorization authenticates the request; OTO's HMAC covers only the identity triplet.
    // Keep the provider's summary. The detailed carrier response can contain address/contact data.
    const message =
      typeof body.errorMessage === "string"
        ? body.errorMessage.slice(0, 512).trim()
        : ""
    try {
      await record(
        kind === "shipmentError"
          ? { ...event, kind, code, ...(message && { message }) }
          : { ...event, kind, status: code }
      )
      return reply(200)
    } catch {
      console.error("OTO sandbox shipment event could not be recorded")
      return reply(503)
    }
  }
}
