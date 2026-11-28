import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import test from "node:test"
import { moneyFromMinor } from "@workspace/commerce/money"
import { createSandboxInstallmentWebhook } from "../src/installment-webhooks.ts"
import { createTabbySandboxCapture } from "../src/tabby.ts"

const reference = "3fa85f64-5717-4562-b3fc-2c963f66afa6"
const captureId = "3fa85f64-5717-4562-b3fc-2c963f66afa7"
const secret = "sandbox-fixture"
const money = (minor) => moneyFromMinor(minor, "SAR")

function request(body, headers) {
  return new Request("https://example.test/webhook", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  })
}

function tamaraToken(secret, expiryOffset = 60) {
  const encode = (data) =>
    Buffer.from(JSON.stringify(data)).toString("base64url")
  const now = Math.floor(Date.now() / 1000)
  const value = [
    encode({ alg: "HS256", typ: "JWT" }),
    encode({ iss: "Tamara", iat: now - 120, exp: now + expiryOffset }),
  ].join(".")
  const signature = createHmac("sha256", secret)
    .update(value)
    .digest("base64url")
  return "Bearer " + value + "." + signature
}

test("Tabby uses the registered header, ignores live events and retries an unbound payment", async () => {
  let matched = false
  const events = []
  const webhook = createSandboxInstallmentWebhook({
    provider: "tabby",
    secret,
    reconcile: async (event) => {
      events.push(event)
      return matched
    },
  })
  const body = { id: reference, status: "authorized", is_test: true }
  assert.equal(
    (await webhook(request(body, { "x-auth-key": "incorrect" }))).status,
    401
  )
  assert.equal(
    (
      await webhook(
        request({ ...body, is_test: false }, { "x-auth-key": secret })
      )
    ).status,
    200
  )
  assert.deepEqual(events, [])
  assert.equal(
    (await webhook(request(body, { "x-auth-key": secret }))).status,
    503
  )
  matched = true
  assert.equal(
    (await webhook(request(body, { "x-auth-key": secret }))).status,
    200
  )
  assert.deepEqual(events[0], {
    id: reference + ":authorized",
    reference,
    expected: "authorized",
  })
})

test("Tamara verifies the JWT and uses the capture identifier for replay protection", async () => {
  const events = []
  const webhook = createSandboxInstallmentWebhook({
    provider: "tamara",
    secret,
    reconcile: async (event) => {
      events.push(event)
      return true
    },
  })
  const body = {
    order_id: reference,
    event_type: "order_captured",
    data: { capture_id: captureId },
  }
  assert.equal(
    (await webhook(request(body, { authorization: tamaraToken("incorrect") })))
      .status,
    401
  )
  assert.equal(
    (await webhook(request(body, { authorization: tamaraToken(secret, -60) })))
      .status,
    401
  )
  assert.equal(
    (
      await webhook(
        request(
          { ...body, event_type: "order_approved" },
          { authorization: tamaraToken(secret) }
        )
      )
    ).status,
    200
  )
  assert.deepEqual(events, [])
  assert.equal(
    (await webhook(request(body, { authorization: tamaraToken(secret) })))
      .status,
    200
  )
  assert.deepEqual(events, [{ id: captureId, reference, expected: "captured" }])
})

test("Tabby submits the exact full amount and stable idempotency reference to the configured region", async () => {
  const calls = []
  const gateway = createTabbySandboxCapture({
    region: "sa",
    secretKey: "sk_test_fixture",
    fetcher: async (url, init) => {
      calls.push([url, JSON.parse(init.body)])
      return new Response(null, { status: 200 })
    },
  })
  const amounts = {
    total: money("1250"),
    shipping: money("100"),
    tax: money("150"),
  }
  await gateway.capture(reference, amounts)
  await gateway.capture(reference, amounts)
  assert.deepEqual(
    calls,
    Array.from({ length: 2 }, () => [
      "https://api.tabby.sa/api/v2/payments/" + reference + "/captures",
      {
        amount: "12.50",
        reference_id: reference,
        shipping_amount: "1.00",
        tax_amount: "1.50",
      },
    ])
  )
})
