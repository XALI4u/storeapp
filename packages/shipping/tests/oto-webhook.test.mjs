import assert from "node:assert/strict"
import { createHmac, randomUUID } from "node:crypto"
import test from "node:test"
import { MongoClient } from "mongodb"
import {
  createSandboxDispatch,
  initializeSandboxDispatch,
  readSandboxShipment,
  recordSandboxShipmentEvent,
} from "../src/dispatch.ts"
import { createOtoShipmentWebhook } from "../src/oto-webhook.ts"

const secretKey = "test-signing-secret"
const authorizationKey = "test-authorization-key"
const reference = "order-reference"
const now = Date.now()
const uri = process.env.MONGODB_TEST_URI

function request(event, offset = 0, auth = authorizationKey, modify = {}) {
  const timestamp = String(now + offset)
  const code = event.status ?? event.errorCode
  const signature = createHmac("sha256", secretKey)
    .update(`${reference}:${code}:${timestamp}`)
    .digest("base64")
  return new Request("https://example.test/api/shipping/oto", {
    method: "POST",
    headers: { authorization: auth },
    body: JSON.stringify({
      orderId: reference,
      timestamp,
      signature,
      ...event,
      ...modify,
    }),
  })
}

test("OTO rejects spoofed notices and returns a retryable response if persistence fails", async () => {
  const handler = createOtoShipmentWebhook({
    secretKey,
    authorizationKey,
    record: async () => assert.fail("Unverified event reached persistence"),
  })
  assert.equal(
    (await handler(request({ status: "delivered" }, 0, "wrong"))).status,
    401
  )
  assert.equal(
    (
      await handler(
        request({ status: "pickedUp" }, 0, authorizationKey, {
          status: "delivered",
        })
      )
    ).status,
    401
  )
  assert.equal(
    (
      await handler(
        request({ status: "pickedUp" }, 0, authorizationKey, {
          signature: "bad",
        })
      )
    ).status,
    400
  )
  let attempts = 0
  const retry = createOtoShipmentWebhook({
    secretKey,
    authorizationKey,
    record: async () => {
      if (++attempts === 1) throw new Error("simulated interruption")
    },
  })
  assert.equal((await retry(request({ status: "delivered" }))).status, 503)
  assert.equal((await retry(request({ status: "delivered" }))).status, 200)
})

test(
  "OTO webhook updates a shipment without polling and commits each event once",
  { skip: !uri },
  async () => {
    assert.match(uri, /^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/?$/)
    const client = new MongoClient(uri)
    const db = client.db("shipping_test_" + randomUUID().replaceAll("-", ""))
    try {
      await initializeSandboxDispatch(db)
      const dispatch = createSandboxDispatch(db, {
        status: async () => ({ state: "branchAssigned", cancelled: false }),
        create: async () => {},
      })
      await dispatch.start("order", { reference }, "2828")
      const handler = createOtoShipmentWebhook({
        secretKey,
        authorizationKey,
        record: (event) => recordSandboxShipmentEvent({ client, db }, event),
      })
      const error = {
        errorCode: "deliveryCompanyError",
        errorMessage: "Carrier rejected the recipient address",
      }
      assert.equal((await handler(request(error))).status, 200)
      assert.equal(
        (await readSandboxShipment(db, "order")).shipmentError.message,
        error.errorMessage
      )
      const deliveries = await Promise.all([
        handler(request({ status: "inTransit" }, 30)),
        handler(request({ status: "inTransit" }, 30)),
      ])
      assert.deepEqual(
        deliveries.map(({ status }) => status),
        [200, 200]
      )
      assert.equal(
        (await handler(request({ status: "pickedUp" }, 20))).status,
        200
      )
      assert.equal((await handler(request(error))).status, 200)
      let shipment = await readSandboxShipment(db, "order")
      assert.equal(shipment.state, "in-transit")
      assert.equal(shipment.shipmentError, undefined)
      assert.equal(
        (await handler(request({ status: "delivered" }, 40))).status,
        200
      )
      // A later browser query can enrich metadata without changing a confirmed final state.
    const maintenance = await createSandboxDispatch(db, {
        status: async () => ({
          state: "pickedUp",
          shipmentId: "oto-shipment",
          cancelled: false,
        }),
    }).syncPending(1)
    assert.deepEqual(maintenance, { selected: 1, checked: 1, failed: 0 })
    shipment = await readSandboxShipment(db, "order")
      assert.equal(shipment.state, "delivered")
      assert.equal(shipment.shipmentId, "oto-shipment")
      assert.equal(
        await db.collection("otoSandboxShipmentEvents").countDocuments(),
        4
      )
    } finally {
      try {
        await db.dropDatabase()
      } finally {
        await client.close()
      }
    }
  }
)
