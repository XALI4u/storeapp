import "server-only"

import { createHmac, timingSafeEqual } from "node:crypto"
import { isRecord, paymentUuid } from "./lookup.ts"
import { stripeSessionId } from "./hosted-checkout.ts"

// https://docs.stripe.com/events/manage-webhook-endpoints
const signatureToleranceSeconds = 300
const maxBodyBytes = 256 * 1024

function validSignature(
  raw: Buffer,
  header: string,
  secret: string,
  now: number
) {
  const fields = header.split(",").map((field) => field.trim())
  const timestamps = fields.filter((field) => field.startsWith("t="))
  const timestamp = timestamps[0]?.slice(2)
  if (
    timestamps.length !== 1 ||
    !timestamp ||
    !/^\d+$/.test(timestamp) ||
    Math.abs(Math.floor(now / 1000) - Number(timestamp)) >
      signatureToleranceSeconds
  )
    return false
  const expected = createHmac("sha256", secret)
    .update(timestamp + ".")
    .update(raw)
    .digest()
  return fields.some(
    (field) =>
      /^v1=[a-f0-9]{64}$/.test(field) &&
      timingSafeEqual(expected, Buffer.from(field.slice(3), "hex"))
  )
}

export function createStripeSandboxWebhook({
  secret,
  reconcile,
  reconcileSubscription,
}: {
  secret: string
  reconcile: (
    event: { id: string; reference: string; expected: "captured" | "failed" },
    signal: AbortSignal
  ) => Promise<boolean>
  reconcileSubscription?: (
    event: { reference: string; at: Date; expired: boolean; checkout?: string },
    signal: AbortSignal
  ) => Promise<boolean>
}) {
  if (!/^whsec_\S+$/.test(secret))
    throw new Error("INVALID_STRIPE_WEBHOOK_SECRET")
  return async (request: Request) => {
    const reply = (status: number) => new Response(null, { status })
    const signature = request.headers.get("stripe-signature")
    if (!signature) return reply(401)
    if (!request.body) return reply(400)

    const reader = request.body.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    let event: unknown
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
      const raw = Buffer.concat(chunks, size)
      if (!validSignature(raw, signature, secret, Date.now())) return reply(401)
      event = JSON.parse(raw.toString("utf8"))
    } catch {
      return reply(400)
    } finally {
      reader.releaseLock()
    }

    if (
      !isRecord(event) ||
      event.object !== "event" ||
      typeof event.type !== "string" ||
      typeof event.livemode !== "boolean"
    )
      return reply(400)
    if (event.livemode) return reply(204)
    // A payment_intent.payment_failed can be retried with another payment method.
    const sessionEvent =
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.expired"
    const intent = isRecord(event.data) ? event.data.object : null
    const subscriptionSession =
      sessionEvent && isRecord(intent) && intent.mode === "subscription"
    const invoiceEvent =
      event.type === "invoice.paid" || event.type === "invoice.payment_failed"
    const subscriptionEvent =
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    if (subscriptionSession || invoiceEvent || subscriptionEvent) {
      if (!reconcileSubscription) return reply(204)
      if (
        !isRecord(intent) ||
        intent.livemode !== false ||
        typeof event.created !== "number" ||
        !Number.isSafeInteger(event.created) ||
        typeof event.id !== "string" ||
        !/^evt_[A-Za-z0-9]+$/.test(event.id)
      )
        return reply(400)
      const at = new Date(1000 * event.created)
      if (!Number.isFinite(at.getTime())) return reply(400)
      const expired =
        subscriptionSession && event.type === "checkout.session.expired"
      const reference = subscriptionSession
        ? intent.client_reference_id
        : intent.id
      if (
        subscriptionSession &&
        (typeof reference !== "string" || !paymentUuid.test(reference))
      )
        return reply(204)
      const type = subscriptionSession
        ? "checkout.session"
        : invoiceEvent
          ? "invoice"
          : "subscription"
      const pattern = subscriptionSession
        ? paymentUuid
        : invoiceEvent
          ? /^in_[A-Za-z0-9]+$/
          : /^sub_[A-Za-z0-9]+$/
      if (
        intent.object !== type ||
        typeof reference !== "string" ||
        !pattern.test(reference)
      )
        return reply(400)
      if (
        subscriptionSession &&
        (typeof intent.id !== "string" || !stripeSessionId.test(intent.id))
      )
        return reply(400)
      try {
        return reply(
          (await reconcileSubscription(
            {
              reference,
              at,
              expired,
              ...(subscriptionSession && { checkout: intent.id as string }),
            },
            AbortSignal.any([request.signal, AbortSignal.timeout(10_000)])
          ))
            ? 204
            : 503
        )
      } catch {
        return reply(503)
      }
    }
    if (
      !sessionEvent &&
      event.type !== "payment_intent.succeeded" &&
      event.type !== "payment_intent.canceled"
    )
      return reply(204)
    if (
      !isRecord(intent) ||
      intent.object !==
        (sessionEvent ? "checkout.session" : "payment_intent") ||
      intent.livemode !== false ||
      typeof intent.id !== "string" ||
      !(sessionEvent ? stripeSessionId : /^pi_[A-Za-z0-9]+$/).test(intent.id) ||
      typeof event.id !== "string" ||
      !/^evt_[A-Za-z0-9]+$/.test(event.id)
    )
      return reply(400)
    try {
      const matched = await reconcile(
        {
          id: event.id,
          reference: intent.id,
          expected:
            event.type === "payment_intent.succeeded" ||
            event.type === "checkout.session.completed"
              ? "captured"
              : "failed",
        },
        AbortSignal.any([request.signal, AbortSignal.timeout(10_000)])
      )
      if (!matched) return reply(503)
    } catch {
      return reply(503)
    }
    return reply(204)
  }
}
