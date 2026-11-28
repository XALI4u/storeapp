import { checkoutSimulationEnabled } from "@workspace/commerce/carts/simulation"
import { connectDatabase } from "@workspace/database/server"
import { createOrderService } from "@workspace/commerce/orders/server"
import {
  applySubscriptionObservation,
  expireSubscriptionCheckout,
  matchSubscriptionCheckout,
} from "@workspace/commerce/orders/subscriptions"
import { stripeSessionId } from "@workspace/payments/hosted-checkout"
import { stripeForStore } from "@/features/checkout/stripe"
import { getStoreDatabaseConfig } from "@/server/store-config"

export async function POST(request: Request) {
  try {
    const config = getStoreDatabaseConfig()
    if (!checkoutSimulationEnabled(config.uri, process.env))
      return new Response(null, { status: 404 })
    const stripe = await stripeForStore()
    if (!stripe) return new Response(null, { status: 404 })
    return stripe.webhook({
      reconcileSubscription: async (event, signal) => {
        const { db } = await connectDatabase(config)
        if (event.expired) {
          await expireSubscriptionCheckout(
            db,
            event.reference,
            "stripe",
            event.checkout
          )
          return true
        }
        if (event.checkout) {
          const row = await matchSubscriptionCheckout(
            db,
            event.reference,
            event.checkout
          )
          if (!row) return false
          if (row.paidUntil || row.closed) return true
          const observed = await stripe.subscriptionCheckout(
            { id: row._id, reference: event.checkout, price: row.price },
            signal
          )
          if (observed === "expired") {
            await expireSubscriptionCheckout(
              db,
              row._id,
              "stripe",
              event.checkout
            )
            return true
          }
          return !observed || (await applySubscriptionObservation(db, observed))
        }
        const observation = await stripe.billingReader()(event, signal)
        return (
          !observation || (await applySubscriptionObservation(db, observation))
        )
      },
      reconcile: async (event, signal) => {
        const orders = createOrderService({
          ...(await connectDatabase(config)),
          env: process.env,
        })
        return orders.reconcileCheckoutEvent(
          stripeSessionId.test(event.reference)
            ? stripe.checkoutReader()
            : stripe.intentReader(),
          event,
          signal
        )
      },
    })(request)
  } catch {
    return new Response(null, { status: 503 })
  }
}
