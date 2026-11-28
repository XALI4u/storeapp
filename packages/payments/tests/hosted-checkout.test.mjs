import assert from "node:assert/strict"
import test from "node:test"
import { moneyFromMinor } from "@workspace/commerce/money"
import {
  startStripeCheckout,
  startStripeSubscriptionCheckout,
  createStripeCheckoutReader,
  startTabbyCheckout,
  startTamaraCheckout,
} from "../src/hosted-checkout.ts"

const money = (value) => moneyFromMinor(value, "SAR")
const reference = "3fa85f64-5717-4562-b3fc-2c963f66afa6"
const input = {
  reference,
  total: money("1250"),
  shipping: money("100"),
  tax: money("150"),
  locale: "ar",
  description: "Test order",
  returnUrl: "https://example.test/checkout",
  email: "buyer@example.test",
  address: {
    country: "SA",
    postalCode: "12345",
    city: "Riyadh",
    street: "Example street",
  },
  contact: {
    firstName: "Test",
    lastName: "Buyer",
    phone: "+966500000001",
    region: "Riyadh",
    addressLine2: "Apartment 2",
  },
  lines: [
    {
      offerId: "offer",
      name: "Test item",
      quantity: 2,
      unitPrice: money("500"),
      sku: "SKU-1",
      category: "Books",
    },
  ],
  risk: {
    registeredAt: new Date("2026-08-01T00:00:00Z"),
    count: 0,
    first: null,
    last: null,
  },
}

test("Stripe creates a monthly subscription session tied to the core subscription", async () => {
  const stripe = { secretKey: "sk_test_fixture" }
  const subscriptionId = "405a8f64-5717-4562-b3fc-2c963f66afa6"
  const session = {
    id: "cs_test_fixture",
    object: "checkout.session",
    mode: "subscription",
    livemode: false,
    client_reference_id: reference,
    amount_total: 1250,
    currency: "sar",
    status: "open",
    url: "https://checkout.stripe.com/c/pay/session",
  }
  const checkout = await startStripeSubscriptionCheckout(
    stripe,
    { ...input, subscriptionId },
    async (url, init) => {
      assert.equal(url, "https://api.stripe.com/v1/checkout/sessions")
      assert.equal(init.headers["idempotency-key"], reference)
      assert.equal(init.body.get("mode"), "subscription")
      assert.equal(init.body.get("locale"), "auto")
      assert.equal(init.body.has("expires_at"), false)
      assert.equal(
        init.body.get("line_items[0][price_data][recurring][interval]"),
        "month"
      )
      assert.equal(init.body.get("line_items[0][price_data][unit_amount]"), "1250")
      assert.equal(
        init.body.get("subscription_data[metadata][store_subscription_id]"),
        subscriptionId
      )
      return Response.json(session)
    }
  )
  assert.deepEqual(checkout, { reference: session.id, url: session.url })
  await assert.rejects(
    startStripeSubscriptionCheckout(
      stripe,
      { ...input, subscriptionId },
      async () => Response.json({ ...session, mode: "payment" })
    ),
    /INVALID_STRIPE_CHECKOUT/
  )
})

test("Stripe creates a card session with the reviewed total and verifies its captured intent", async () => {
  const stripe = { secretKey: "sk_test_fixture" }
  const session = {
    id: "cs_test_fixture",
    object: "checkout.session",
    mode: "payment",
    livemode: false,
    client_reference_id: reference,
    amount_total: 1250,
    currency: "sar",
    status: "open",
    url: "https://checkout.stripe.com/c/pay/session",
  }
  const checkout = await startStripeCheckout(
    stripe,
    input,
    async (url, init) => {
      assert.equal(url, "https://api.stripe.com/v1/checkout/sessions")
      assert.equal(init.headers["idempotency-key"], reference)
      assert.equal(init.body.get("payment_method_types[0]"), "card")
      assert.equal(
        init.body.get("line_items[0][price_data][unit_amount]"),
        "1250"
      )
      return Response.json(session)
    }
  )
  assert.equal(checkout.reference, session.id)
  const reader = createStripeCheckoutReader({
    ...stripe,
    fetcher: async (url) => {
      if (url.endsWith(session.id))
        return Response.json({
          ...session,
          status: "complete",
          payment_status: "paid",
          payment_intent: "pi_fixture",
        })
      assert.match(url, /payment_intents\/pi_fixture\?/)
      return Response.json({
        object: "payment_intent",
        id: "pi_fixture",
        livemode: false,
        status: "succeeded",
        currency: "sar",
        amount: 1250,
        amount_received: 1250,
        latest_charge: {
          object: "charge",
          payment_intent: "pi_fixture",
          currency: "sar",
          amount_captured: 1250,
          amount_refunded: 0,
        },
      })
    },
  })
  const result = await reader.read(checkout.reference)
  assert.equal(result.status, "captured")
  assert.equal(result.reference, session.id)
})

test("Tabby needs an eligible installment product and declines a forged payment destination", async () => {
  const config = {
    secretKey: "sk_test_fixture",
    region: "sa",
    merchantCode: "merchant",
  }
  const response = (web_url) => ({
    status: "created",
    payment: { id: reference, is_test: true, amount: "12.50", currency: "SAR" },
    configuration: { available_products: { installments: [{ web_url }] } },
  })
  const session = await startTabbyCheckout(config, input, async (url, init) => {
    assert.equal(url, "https://api.tabby.sa/api/v2/checkout")
    const body = JSON.parse(init.body)
    assert.equal(body.payment.order.items[0].category, "Books")
    assert.equal(body.payment.order.reference_id, reference)
    return Response.json(response("https://checkout.tabby.ai/?sessionId=test"))
  })
  assert.equal(session.reference, reference)
  assert.equal(
    await startTabbyCheckout(config, input, async () =>
      Response.json({ status: "rejected" })
    ),
    null
  )
  await assert.rejects(
    startTabbyCheckout(config, input, async () =>
      Response.json(response("https://checkout.tabby.ai.example.test/pay"))
    ),
    /INVALID_HOSTED_CHECKOUT_URL/
  )
})

test("Tamara uses catalog SKU and verified purchase history in the Sandbox checkout request", async () => {
  const session = await startTamaraCheckout(
    "tamara-test",
    input,
    async (url, init) => {
      assert.equal(url, "https://api-sandbox.tamara.co/checkout")
      const body = JSON.parse(init.body)
      assert.deepEqual(body.total_amount, { amount: 12.5, currency: "SAR" })
      assert.equal(body.items[0].sku, "SKU-1")
      assert.deepEqual(body.items[0].total_amount, {
        amount: 10,
        currency: "SAR",
      })
      assert.deepEqual(body.risk_assessment, {
        is_premium_customer: false,
        account_creation_date: "01-08-2026",
        total_order_count: 0,
        date_first_paid: null,
        date_last_paid: null,
      })
      return Response.json({
        order_id: reference,
        status: "new",
        checkout_url: "https://checkout-sandbox.tamara.co/checkout/test",
      })
    }
  )
  assert.equal(session.reference, reference)
})
