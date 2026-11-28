import assert from "node:assert/strict"
import test from "node:test"
import { moneyFromMinor } from "@workspace/commerce/money"
import { verifyPayment } from "../src/contracts.ts"
import { createMoyasarSandbox } from "../src/moyasar.ts"
import { createStripeReader } from "../src/stripe.ts"
import { createTabbyReader } from "../src/tabby.ts"
import { createTamaraReader } from "../src/tamara.ts"

const reference = "3fa85f64-5717-4562-b3fc-2c963f66afa6"

test("Moyasar closes unused intents and preserves a concurrent fulfillment", async () => {
  const expected = { amount: 1250, currency: "SAR" }
  let status = "created"
  let expiresAt = "2000-01-01T00:00:00Z"
  let cancelRequests = 0
  let fulfillOnCancel = false
  const gateway = createMoyasarSandbox({
    secretKey: "sk_test_fixture",
    fetcher: async (url, init) => {
      const path = "/v1/payment_intents/" + reference
      if (init.method === "POST") {
        assert.equal(new URL(url).pathname, path + "/cancel")
        cancelRequests++
        if (fulfillOnCancel) {
          status = "fulfilled"
          return new Response(null, { status: 400 })
        }
        status = "canceled"
      } else assert.equal(new URL(url).pathname, path)
      return Response.json({
        id: reference, client_secret: "pi_secret_fixture", status,
        expires_at: expiresAt, ...expected,
      })
    },
  })
  assert.equal(await gateway.checkoutIntentState(reference, expected, true), "closed")
  assert.equal(cancelRequests, 0)
  expiresAt = "2099-01-01T00:00:00Z"
  assert.equal(await gateway.checkoutIntentState(reference, expected, false), "open")
  assert.equal(await gateway.checkoutIntentState(reference, expected, true), "closed")
  status = "created"
  fulfillOnCancel = true
  assert.equal(await gateway.checkoutIntentState(reference, expected, true), "fulfilled")
  assert.equal(cancelRequests, 2)
  await assert.rejects(
    gateway.checkoutIntentState(reference, { ...expected, amount: 9999 }, true),
    /INVALID_MOYASAR_INTENT/
  )
})

function verify(observation, minor, currency = "SAR") {
  return verifyPayment(
    {
      provider: observation.provider,
      reference: observation.reference,
      amount: moneyFromMinor(minor, currency),
    },
    observation
  )
}

test("Tabby distinguishes authorization, a closed partial capture, and full capture", async () => {
  const read = (overrides) =>
    createTabbyReader({
      secretKey: "fixture",
      fetcher: async (url, init) => {
        assert.equal(url, "https://api.tabby.ai/api/v2/payments/" + reference)
        assert.equal(init.headers.authorization, "Bearer fixture")
        return Response.json({
          id: reference,
          amount: "100.03",
          currency: "SAR",
          status: "AUTHORIZED",
          captures: null,
          refunds: null,
          ...overrides,
        })
      },
    }).read(reference)

  assert.equal(verify(await read({}), "10003"), "authorized")
  assert.equal(verify(await read({ status: "EXPIRED" }), "10003"), "failed")
  const captures = [{ id: "capture-1", amount: "50.01" }]
  assert.equal(
    verify(await read({ status: "CLOSED", captures }), "10003"),
    "requires-review"
  )
  const fullyCaptured = [...captures, { id: "capture-2", amount: "50.02" }]
  assert.equal(
    verify(await read({ status: "CLOSED", captures: fullyCaptured }), "10003"),
    "captured"
  )
  assert.equal(
    verify(
      await read({
        status: "CLOSED",
        captures: fullyCaptured,
        refunds: [{ id: "refund-1", amount: "0.01" }],
      }),
      "10003"
    ),
    "requires-review"
  )
  await assert.rejects(
    read({ captures: [...captures, ...captures] }),
    /INVALID_TABBY_RESPONSE/
  )
  await assert.rejects(read({ id: "other" }), /INVALID_TABBY_RESPONSE/)
})

test("Tamara checks totals and never treats approval or partial capture as confirmation", async () => {
  const controller = new AbortController()
  const total = { amount: 100.025, currency: "KWD" }
  const zero = { ...total, amount: 0 }
  const read = (overrides) =>
    createTamaraReader({
      apiToken: "fixture",
      environment: "sandbox",
      fetcher: async (url, init) => {
        assert.equal(url, "https://api-sandbox.tamara.co/orders/" + reference)
        assert.equal(init.headers.authorization, "Bearer fixture")
        assert.equal(init.signal, controller.signal)
        assert.equal(init.cache, "no-store")
        assert.equal(init.redirect, "error")
        return Response.json({
          order_id: reference,
          total_amount: total,
          captured_amount: zero,
          refunded_amount: zero,
          status: "approved",
          ...overrides,
        })
      },
    }).read(reference, controller.signal)

  assert.equal(verify(await read({}), "100025", "KWD"), "pending")
  assert.equal(
    verify(await read({ status: "authorised" }), "100025", "KWD"),
    "authorized"
  )
  assert.equal(
    verify(
      await read({
        status: "partially_captured",
        captured_amount: { ...total, amount: 25 },
      }),
      "100025",
      "KWD"
    ),
    "requires-review"
  )
  assert.equal(
    verify(
      await read({
        status: "fully_captured",
        captured_amount: total,
      }),
      "100025",
      "KWD"
    ),
    "captured"
  )
  assert.equal(
    verify(
      await read({
        status: "fully_refunded",
        captured_amount: total,
        refunded_amount: total,
      }),
      "100025",
      "KWD"
    ),
    "refunded"
  )
  await assert.rejects(
    read({ refunded_amount: { ...zero, currency: "SAR" } }),
    /INVALID_TAMARA_RESPONSE/
  )
})

test("Stripe matches the expanded charge, mode, and provider currency units", async () => {
  const intentId = "pi_Fixture123"
  const charge = {
    object: "charge",
    payment_intent: intentId,
    currency: "isk",
    amount_captured: 500,
    amount_refunded: 0,
  }
  const read = (overrides) =>
    createStripeReader({
      secretKey: "sk_test_fixture",
      apiVersion: "2026-10-28.endive",
      fetcher: async (url, init) => {
        const endpoint = new URL(url)
        assert.equal(endpoint.origin, "https://api.stripe.com")
        assert.equal(endpoint.pathname, "/v1/payment_intents/" + intentId)
        assert.equal(endpoint.searchParams.get("expand[]"), "latest_charge")
        assert.equal(init.headers["Stripe-Version"], "2026-10-28.endive")
        return Response.json({
          id: intentId,
          object: "payment_intent",
          livemode: false,
          currency: "isk",
          amount: 500,
          amount_received: 500,
          status: "succeeded",
          latest_charge: charge,
          ...overrides,
        })
      },
    }).read(intentId)

  assert.equal(verify(await read({}), "5", "ISK"), "captured")
  assert.equal(
    verify(
      await read({
        status: "requires_payment_method",
        amount_received: 0,
        latest_charge: null,
      }),
      "5",
      "ISK"
    ),
    "pending"
  )
  assert.equal(
    verify(
      await read({
        latest_charge: { ...charge, amount_refunded: 100 },
      }),
      "5",
      "ISK"
    ),
    "requires-review"
  )
  await assert.rejects(
    read({ latest_charge: { ...charge, payment_intent: "pi_Other" } }),
    /INVALID_STRIPE_RESPONSE/
  )
  await assert.rejects(
    read({ latest_charge: charge.payment_intent }),
    /INVALID_STRIPE_RESPONSE/
  )
  await assert.rejects(read({ livemode: true }), /INVALID_STRIPE_RESPONSE/)
  await assert.rejects(read({ amount: 501 }), /INVALID_STRIPE_RESPONSE/)
})
