import "server-only"

import {
  applySubscriptionObservation,
  claimSubscriptionReturnCheck,
  expireSubscriptionCheckout,
  readSubscriptionReturn,
} from "@workspace/commerce/orders/subscriptions"
import {
  moyasarReference,
  hostedReference,
  moyasarSandbox,
  sandboxCheckout,
  sandboxOrders,
} from "./sandbox"
import { hostedReader } from "./hosted"
import { stripeForStore } from "./stripe"
import { subscriptionDatabase } from "@/features/subscriptions/server"

export type PaymentReturn = {
  kind: "order" | "subscription"
  reference: string
}

export function parsePaymentReturn(
  kind: unknown,
  reference: unknown
): PaymentReturn | null {
  if (typeof reference !== "string") return null
  if (kind === "subscription" && moyasarReference.test(reference))
    return { kind, reference }
  if (
    kind === "order" &&
    (hostedReference.test(reference) || moyasarReference.test(reference))
  )
    return { kind, reference }
  return null
}

export async function readPaymentReturn(
  payment: PaymentReturn,
  accountId: string
) {
  if (payment.kind === "subscription") {
    const row = await readSubscriptionReturn(
      subscriptionDatabase(),
      accountId,
      payment.reference
    )
    if (!row || row.gateway !== "stripe") return "missing"
    if (row.paidUntil) return "complete"
    return row.closed || row.state === "ended" ? "expired" : "pending"
  }
  const config = sandboxCheckout()
  const order =
    config &&
    (await sandboxOrders(config).checkoutOrder(
      accountId,
      undefined,
      payment.reference
    ))
  if (!order) return "missing"
  if (order.status === "awaiting-payment") return "pending"
  return order.status === "expired" ? "expired" : "complete"
}

// The provider deadline also bounds how often an attempt can start a new lookup.
const lookupTimeoutMs = 10_000

export async function reconcilePaymentReturn(
  payment: PaymentReturn,
  accountId: string
) {
  const until = new Date(Date.now() + lookupTimeoutMs)
  const signal = AbortSignal.timeout(lookupTimeoutMs)
  if (payment.kind === "subscription") {
    const db = subscriptionDatabase()
    const row = await claimSubscriptionReturnCheck(
      db,
      accountId,
      payment.reference,
      until
    )
    if (!row?.checkout) return
    const stripe = await stripeForStore()
    const observed = await stripe?.subscriptionCheckout(
      { id: row._id, reference: row.checkout.reference, price: row.price },
      signal
    )
    if (observed === "expired")
      await expireSubscriptionCheckout(
        db,
        row._id,
        "stripe",
        row.checkout.reference
      )
    else if (observed) await applySubscriptionObservation(db, observed)
    return
  }
  const config = sandboxCheckout()
  if (!config) return
  const orders = sandboxOrders(config)
  const order = await orders.checkoutOrder(
    accountId,
    undefined,
    payment.reference
  )
  if (!order || (order.provider === "moyasar" && !order.checkout?.intentId))
    return
  const claimed = await orders.claimCheckoutReturnCheck(
    order._id,
    accountId,
    until
  )
  if (!claimed?.paymentReference) return
  const reader =
    claimed.provider === "moyasar"
      ? (await moyasarSandbox(config))?.gateway.reader
      : await hostedReader(claimed.provider)
  if (reader)
    await orders.reconcilePayment(reader, claimed.paymentReference, signal)
}
