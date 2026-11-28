import "server-only"

import { stripeHeaders, stripeSessionId } from "./hosted-checkout.ts"
import { isRecord, lookup, paymentUuid } from "./lookup.ts"
import { stripeMoney } from "./stripe.ts"
import type { Money } from "@workspace/commerce/money"

const api = "https://api.stripe.com/v1/"
const subscriptionId = /^sub_[A-Za-z0-9]+$/
const invoiceId = /^in_[A-Za-z0-9]+$/

export async function readStripeSubscriptionCheckout(
  config: StripeBillingConfig,
  input: { id: string; reference: string; price: Money },
  signal: AbortSignal
) {
  if (!paymentUuid.test(input.id) || !stripeSessionId.test(input.reference))
    throw new Error("INVALID_STRIPE_SESSION")
  const now = new Date()
  const session = await lookup(
    config.fetcher ?? fetch,
    api + "checkout/sessions/" + input.reference,
    stripeHeaders(config),
    "STRIPE_BILLING",
    signal
  )
  if (
    !isRecord(session) ||
    session.object !== "checkout.session" ||
    session.id !== input.reference ||
    session.livemode !== false ||
    session.mode !== "subscription" ||
    session.client_reference_id !== input.id ||
    session.currency !== input.price.currency.toLowerCase() ||
    stripeMoney(session.amount_total, input.price.currency).minor !==
      input.price.minor
  )
    throw new Error("INVALID_STRIPE_SUBSCRIPTION_CHECKOUT")
  if (session.status === "expired" && session.payment_status === "unpaid")
    return "expired" as const
  if (session.status !== "complete" || session.payment_status !== "paid")
    return null
  if (
    typeof session.invoice !== "string" ||
    !invoiceId.test(session.invoice) ||
    typeof session.subscription !== "string" ||
    !subscriptionId.test(session.subscription)
  )
    throw new Error("UNBOUND_STRIPE_SUBSCRIPTION_CHECKOUT")
  const observation = await createStripeBillingReader(config)(
    { reference: session.invoice, at: now },
    signal
  )
  if (
    !observation ||
    observation.id !== input.id ||
    observation.reference !== session.subscription
  )
    throw new Error("STRIPE_SUBSCRIPTION_CHECKOUT_MISMATCH")
  return observation.paid ? observation : null
}

export type StripeRenewalChange = "pause" | "resume" | "cancel"
type StripeBillingConfig = {
  secretKey: string
  apiVersion?: string
  fetcher?: typeof fetch
}

export async function readStripeSubscriptionRenewal(
  config: StripeBillingConfig,
  input: { id: string; reference: string },
  signal: AbortSignal
) {
  if (!paymentUuid.test(input.id) || !subscriptionId.test(input.reference))
    throw new Error("INVALID_STRIPE_SUBSCRIPTION_REFERENCE")
  const at = new Date()
  const row = stripeSubscription(
    await lookup(
      config.fetcher ?? fetch,
      api + "subscriptions/" + input.reference,
      stripeHeaders(config),
      "STRIPE_BILLING",
      signal
    ),
    input.reference
  )
  if (subscriptionIdentity(row) !== input.id)
    throw new Error("STRIPE_SUBSCRIPTION_CHECKOUT_MISMATCH")
  const invoice = row.latest_invoice
  if (
    invoice !== null &&
    (typeof invoice !== "string" || !invoiceId.test(invoice))
  )
    throw new Error("INVALID_STRIPE_BILLING_INVOICE")
  const observed = await createStripeBillingReader(config)(
    { reference: invoice ?? input.reference, at },
    signal
  )
  if (
    !observed ||
    observed.id !== input.id ||
    observed.reference !== input.reference
  )
    throw new Error("STRIPE_SUBSCRIPTION_CHECKOUT_MISMATCH")
  return observed
}

function stripeSubscription(value: unknown, reference: string) {
  if (
    !isRecord(value) ||
    value.id !== reference ||
    value.object !== "subscription" ||
    value.livemode !== false
  )
    throw new Error("INVALID_STRIPE_BILLING_SUBSCRIPTION")
  return value
}

function subscriptionState(row: Record<string, unknown>) {
  if (row.status === "canceled" || row.status === "incomplete_expired")
    return "ended"
  if (row.cancel_at_period_end === true || typeof row.cancel_at === "number")
    return "ending"
  if (isRecord(row.pause_collection) || row.status === "paused") return "paused"
  return row.status === "active" ? "active" : "past-due"
}

function subscriptionIdentity(row: Record<string, unknown>) {
  return isRecord(row.metadata) ? row.metadata.store_subscription_id : undefined
}

export async function updateStripeSubscriptionRenewal(
  config: StripeBillingConfig,
  input: { id: string; reference: string; change: StripeRenewalChange }
) {
  if (!paymentUuid.test(input.id) || !subscriptionId.test(input.reference))
    throw new Error("INVALID_STRIPE_SUBSCRIPTION_REFERENCE")
  const headers = stripeHeaders(config)
  const fetcher = config.fetcher ?? fetch
  const url = api + "subscriptions/" + input.reference
  const current = stripeSubscription(
    await lookup(
      fetcher,
      url,
      headers,
      "STRIPE_BILLING",
      AbortSignal.timeout(10_000)
    ),
    input.reference
  )
  const state = subscriptionState(current)
  if (
    subscriptionIdentity(current) !== input.id ||
    state === "ended" ||
    (state === "ending" && input.change !== "cancel") ||
    (input.change === "resume" && current.status === "paused") ||
    (input.change === "pause" && state === "past-due")
  )
    throw new Error("STRIPE_SUBSCRIPTION_CHANGE_UNAVAILABLE")
  const parameters = {
    pause: { "pause_collection[behavior]": "void" },
    resume: { pause_collection: "" },
    cancel: { cancel_at_period_end: "true" },
  }
  const response = await fetcher(url, {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
    headers: {
      ...headers,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(parameters[input.change]),
  })
  if (!response.ok) throw new Error("STRIPE_SUBSCRIPTION_CHANGE_UNCONFIRMED")
  const updated = stripeSubscription(await response.json(), input.reference)
  const nextState = subscriptionState(updated)
  if (
    subscriptionIdentity(updated) !== input.id ||
    (input.change === "pause" && nextState !== "paused") ||
    (input.change === "resume" &&
      nextState !== "active" &&
      nextState !== "past-due") ||
    (input.change === "cancel" &&
      nextState !== "ending" &&
      nextState !== "ended")
  )
    throw new Error("STRIPE_SUBSCRIPTION_CHANGE_MISMATCH")
  return {
    id: input.id,
    reference: input.reference,
    gateway: "stripe",
    state: nextState,
    at: new Date(Math.floor(Date.now() / 1000) * 1000),
    nextPaymentAt:
      nextState === "active" || nextState === "past-due"
        ? currentPeriodEnd(updated)
        : undefined,
  } as const
}

function stripeDate(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0)
    return undefined
  const date = new Date(value * 1000)
  return Number.isNaN(date.getTime()) ? undefined : date
}

function currentPeriodEnd(subscription: Record<string, unknown>) {
  const items = isRecord(subscription.items) ? subscription.items.data : null
  const item = Array.isArray(items) && items.length === 1 ? items[0] : null
  return (
    stripeDate(isRecord(item) ? item.current_period_end : undefined) ??
    stripeDate(subscription.current_period_end)
  )
}

// Stripe invoice lines carry the paid service period. The subscription carries
// renewal and cancellation state, which can change independently of payment.
export function createStripeBillingReader(config: StripeBillingConfig) {
  const headers = stripeHeaders(config)
  const read = (path: string, signal?: AbortSignal) =>
    lookup(
      config.fetcher ?? fetch,
      api + path,
      headers,
      "STRIPE_BILLING",
      signal
    )

  return async function readObservation(
    event: { reference: string; at: Date },
    signal?: AbortSignal
  ) {
    let invoice: Record<string, unknown> | undefined
    let reference = event.reference
    if (invoiceId.test(reference)) {
      const data = await read("invoices/" + reference, signal)
      if (
        !isRecord(data) ||
        data.id !== reference ||
        data.object !== "invoice" ||
        data.livemode !== false
      )
        throw new Error("INVALID_STRIPE_BILLING_INVOICE")
      invoice = data
      const details =
        isRecord(data.parent) && isRecord(data.parent.subscription_details)
          ? data.parent.subscription_details
          : null
      const parent = details?.subscription ?? data.subscription
      if (typeof parent !== "string") return null
      reference = parent
    }
    if (!subscriptionId.test(reference))
      throw new Error("INVALID_STRIPE_SUBSCRIPTION_REFERENCE")
    const row = stripeSubscription(
      await read("subscriptions/" + reference, signal),
      reference
    )
    const id = subscriptionIdentity(row)
    if (typeof id !== "string" || !paymentUuid.test(id)) return null
    const state = subscriptionState(row)
    const nextPaymentAt =
      state === "active" || state === "past-due"
        ? currentPeriodEnd(row)
        : undefined
    const lines =
      isRecord(invoice?.lines) && invoice.lines.has_more === false
        ? invoice.lines.data
        : null
    const line = Array.isArray(lines) && lines.length === 1 ? lines[0] : null
    const period = isRecord(line) && isRecord(line.period) ? line.period : null
    const from = stripeDate(period?.start)
    if (invoice?.status !== "paid")
      return {
        id,
        reference,
        gateway: "stripe",
        state,
        at: event.at,
        nextPaymentAt:
          state === "past-due" ? (from ?? nextPaymentAt) : nextPaymentAt,
      } as const

    const until = stripeDate(period?.end)
    const details =
      isRecord(line) && isRecord(line.parent)
        ? line.parent.subscription_item_details
        : null
    const regularCycle = isRecord(details)
      ? details.subscription === reference && details.proration === false
      : isRecord(line) &&
        line.type === "subscription" &&
        line.proration === false
    if (
      (invoice.billing_reason !== "subscription_create" &&
        invoice.billing_reason !== "subscription_cycle") ||
      !regularCycle ||
      !isRecord(line) ||
      !from ||
      !until ||
      from >= until ||
      typeof invoice.currency !== "string" ||
      !/^[a-z]{3}$/.test(invoice.currency) ||
      invoice.amount_paid !== line.amount ||
      line.currency !== invoice.currency
    )
      throw new Error("INVALID_STRIPE_BILLING_PERIOD")
    return {
      id,
      reference,
      gateway: "stripe",
      state,
      at: event.at,
      nextPaymentAt,
      paid: {
        reference: event.reference,
        price: stripeMoney(invoice.amount_paid, invoice.currency.toUpperCase()),
        from,
        until,
      },
    } as const
  }
}
