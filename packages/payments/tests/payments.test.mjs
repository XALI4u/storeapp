import assert from "node:assert/strict"
import test from "node:test"
import { moneyFromMinor } from "@workspace/commerce/money"
import { verifyPayment } from "../src/contracts.ts"
import { createMoyasarReader } from "../src/moyasar.ts"

const reference = "3fa85f64-5717-4562-b3fc-2c963f66afa6"
const expected = {
  provider: "moyasar",
  reference,
  amount: moneyFromMinor("12345", "SAR"),
}
const payload = {
  id: reference,
  status: "captured",
  amount: 12345,
  captured: 12345,
  refunded: 0,
  currency: "SAR",
}

test("server lookup verifies the reference, captured amount and currency", async () => {
  const reader = createMoyasarReader({
    secretKey: "sk_test_fixture",
    fetcher: async (url, request) => {
      assert.equal(url, "https://api.moyasar.com/v1/payments/" + reference)
      assert.equal(
        request.headers.authorization,
        "Basic " + Buffer.from("sk_test_fixture:").toString("base64")
      )
      assert.equal(request.redirect, "error")
      return Response.json({ ...payload, source: { token: "private" } })
    },
  })
  const observation = await reader.read(reference)
  assert.equal(verifyPayment(expected, observation), "captured")
  assert.equal(Object.hasOwn(observation, "source"), false)
  await assert.rejects(
    reader.read("../" + reference),
    /INVALID_MOYASAR_REFERENCE/
  )
  assert.throws(
    () => verifyPayment({ ...expected, reference: "another" }, observation),
    /PAYMENT_MISMATCH/
  )
  assert.throws(
    () =>
      verifyPayment(
        { ...expected, amount: moneyFromMinor("12345", "USD") },
        observation
      ),
    /PAYMENT_MISMATCH/
  )
  assert.equal(
    verifyPayment(expected, {
      ...observation,
      captured: moneyFromMinor("100", "SAR"),
    }),
    "requires-review"
  )
  assert.equal(
    verifyPayment(expected, {
      ...observation,
      refunded: moneyFromMinor("100", "SAR"),
    }),
    "requires-review"
  )
})

test("authorization and provider errors never report a captured payment", async () => {
  const lookup = (fetcher) =>
    createMoyasarReader({ secretKey: "sk_test_fixture", fetcher }).read(
      reference
    )
  const authorized = await lookup(async () =>
    Response.json({ ...payload, status: "authorized", captured: 0 })
  )
  assert.equal(verifyPayment(expected, authorized), "authorized")
  await assert.rejects(
    lookup(async () => new Response(null, { status: 503 })),
    /MOYASAR_LOOKUP_FAILED/
  )
  await assert.rejects(
    lookup(async () => Response.json({ ...payload, status: "unknown" })),
    /INVALID_MOYASAR_RESPONSE/
  )
  await assert.rejects(
    lookup(async () => Response.json({ ...payload, captured: 0.1 })),
    /INVALID_MOYASAR_RESPONSE/
  )
})
