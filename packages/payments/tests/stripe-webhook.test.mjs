import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import test from "node:test"
import { createStripeSandboxWebhook } from "../src/stripe-webhook.ts"

const secret = "whsec_fixture"
const fixture = {
  id: "evt_fixture",
  object: "event",
  type: "payment_intent.succeeded",
  livemode: false,
  data: {
    object: { id: "pi_fixture", object: "payment_intent", livemode: false },
  },
}

function delivery(event, { age = 0, alter = false } = {}) {
  const raw = JSON.stringify(event)
  const timestamp = Math.floor(Date.now() / 1000) - age
  const signature = createHmac("sha256", secret)
    .update(timestamp + "." + raw)
    .digest("hex")
  return new Request("https://example.test/api/payments/stripe", {
    method: "POST",
    body: alter ? raw + "\n" : raw,
    headers: { "stripe-signature": `t=${timestamp},v1=${signature}` },
  })
}

test("Stripe verifies the raw body, timestamp and mode before reconciling terminal events", async () => {
  const events = []
  const handler = createStripeSandboxWebhook({
    secret,
    reconcile: async (event) => {
      events.push(event)
      return true
    },
  })
  assert.equal((await handler(delivery(fixture, { alter: true }))).status, 401)
  assert.equal((await handler(delivery(fixture, { age: 600 }))).status, 401)
  assert.equal(
    (await handler(delivery({ ...fixture, livemode: true }))).status,
    204
  )
  assert.equal(
    (
      await handler(
        delivery({ ...fixture, type: "payment_intent.payment_failed" })
      )
    ).status,
    204
  )
  assert.deepEqual(events, [])
  assert.equal((await handler(delivery(fixture))).status, 204)
  assert.deepEqual(events, [
    { id: "evt_fixture", reference: "pi_fixture", expected: "captured" },
  ])
})

test("Stripe routes a signed completed subscription session to billing with both references", async () => {
  const reference = "388dcee5-062a-445f-888a-a13ab6b3c0fa"
  const event = {
    ...fixture,
    type: "checkout.session.completed",
    created: Math.floor(Date.now() / 1000),
    data: {
      object: {
        id: "cs_test_fixture",
        client_reference_id: reference,
        object: "checkout.session",
        mode: "subscription",
        livemode: false,
      },
    },
  }
  let observed
  const handler = createStripeSandboxWebhook({
    secret,
    reconcile: async () => {
      throw new Error("not an order")
    },
    reconcileSubscription: async (value) => {
      observed = value
      return true
    },
  })
  assert.equal((await handler(delivery(event, { alter: true }))).status, 401)
  assert.equal(observed, undefined)
  assert.equal((await handler(delivery(event))).status, 204)
  assert.deepEqual(observed, {
    reference,
    checkout: "cs_test_fixture",
    expired: false,
    at: new Date(event.created * 1000),
  })
})
