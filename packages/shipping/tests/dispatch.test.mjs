import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { MongoClient } from "mongodb"
import {
  createSandboxDispatch,
  dispatchQueuedSandboxShipments,
  queueSandboxShipment,
  readSandboxShipment,
  readSandboxShipmentProgress,
} from "../src/dispatch.ts"
import { validOtoContactName } from "../src/oto-shipments.ts"
import { normalizeOtoMobile } from "../src/oto-mobile.ts"

const uri = process.env.MONGODB_TEST_URI

test("Saudi mobile contacts accept national and international input and reject incomplete numbers", () => {
  for (const phone of [
    "0551234567",
    "+966 55 123 4567",
    "00966551234567",
    "٠٥٥١٢٣٤٥٦٧",
  ])
    assert.equal(normalizeOtoMobile(phone, "SA"), "+966551234567")
  for (const phone of [
    "50000000",
    "+9660551234567",
    "+971551234567",
    "0113456789",
    "",
  ])
    assert.equal(normalizeOtoMobile(phone, "SA"), null)
})

test(
  "provider observations advance pickup and delivery without overwriting the tracking number",
  { skip: !uri },
  async () => {
    assert.match(uri, /^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/?$/)
    const client = new MongoClient(uri)
    const db = client.db("shipping_test_" + randomUUID().replaceAll("-", ""))
    try {
      let observation = {
        state: "searchingDriver",
        shipmentId: "shipment",
        tracking: "carrier-tracking",
        cancelled: false,
      }
      let reads = 0
      const dispatch = createSandboxDispatch(db, {
        status: async () => {
          reads++
          return observation
        },
        cancel: () =>
          assert.fail(
            "A picked-up shipment must never be cancelled through this workflow"
          ),
      })
      assert.equal(
        (await dispatch.start("order", { reference: "reference" }, "2828"))
          .state,
        "created"
      )
      observation = {
        state: "pickedUp",
        shipmentId: "shipment",
        cancelled: false,
      }
      const beforeCachedCheck = reads
      assert.equal((await dispatch.sync("order", 10000)).state, "created")
      assert.equal(reads, beforeCachedCheck)
      assert.equal((await dispatch.sync("order")).state, "picked-up")
      assert.equal((await dispatch.cancel("order")).state, "picked-up")
      observation = { state: "outForDelivery", cancelled: false }
      assert.equal((await dispatch.sync("order")).state, "in-transit")
      observation = { state: "pickedUp", cancelled: false }
      assert.equal((await dispatch.sync("order")).state, "in-transit")
      observation = { state: "delivered", cancelled: false }
      const delivered = await dispatch.sync("order")
      assert.equal(delivered.state, "delivered")
      assert.equal(delivered.tracking, "carrier-tracking")
    } finally {
      try {
        await db.dropDatabase()
      } finally {
        await client.close()
      }
    }
  }
)

test("OTO contact names reject one-word placeholders and accept full Arabic names", () => {
  assert.equal(validOtoContactName("م"), false)
  assert.equal(validOtoContactName("123 456"), false)
  assert.equal(validOtoContactName("مرسل تجريبي"), true)
  assert.equal(validOtoContactName("مستلم تجريبي"), true)
})

test(
  "a confirmed recipient rejection allows only one corrected shipment request",
  { skip: !uri },
  async () => {
    assert.match(uri, /^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/?$/)
    const client = new MongoClient(uri)
    const db = client.db("shipping_test_" + randomUUID().replaceAll("-", ""))
    try {
      let sends = 0
      let changes = 0
      let providerStatus = "new"
      const dispatch = createSandboxDispatch(db, {
        status: async () => ({ state: providerStatus, cancelled: false }),
        async create() {
          sends += 1
        },
        async correctRecipient() {
          changes += 1
          providerStatus = "branchAssigned"
        },
      })
      await dispatch.start("order", { reference: "reference" }, "2828")
      const correct = () =>
        dispatch.retryRejectedRecipient(
          "order",
          {},
          {},
          { name: "Sandbox Recipient", phone: "+966500000002" },
          "2828"
        )
      await Promise.all([correct(), correct()])
      await correct()
      assert.equal(changes, 1)
      assert.equal(sends, 2)
      assert.ok((await readSandboxShipment(db, "order")).correctionStartedAt)
    } finally {
      try {
        await db.dropDatabase()
      } finally {
        await client.close()
      }
    }
  }
)

test(
  "an interrupted OTO create is reconciled without submitting a second shipment",
  { skip: !uri },
  async () => {
    assert.match(uri, /^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/?$/)
    const client = new MongoClient(uri)
    const db = client.db("shipping_test_" + randomUUID().replaceAll("-", ""))
    try {
      let observation = {
        state: "branchAssigned",
        cancelled: false,
        otoOrderId: "123",
      }
      let sends = 0
      let cancels = 0
      const dispatch = createSandboxDispatch(db, {
        status: async () => observation,
        register: async () => assert.fail("The OTO order already exists"),
        async create() {
          sends += 1
          throw new DOMException("Connection timed out", "TimeoutError")
        },
        async cancel() {
          cancels += 1
          observation = { state: "shipmentCanceled", cancelled: true }
        },
        label: async () => new TextEncoder().encode("%PDF-").buffer,
      })
      const intent = {
        kind: "create",
        from: { name: "Test Sender" },
        to: { name: "Test Recipient" },
      }
      const [revision, duplicate] = await Promise.all([
        queueSandboxShipment(db, "order", intent),
        queueSandboxShipment(db, "order", intent),
      ])
      assert.equal(duplicate, revision)
      assert.ok(revision)
      await queueSandboxShipment(db, "unrelated", intent)
      assert.deepEqual(await readSandboxShipmentProgress(db, "order"), {
        request: "queued",
        shipment: null,
      })
      assert.equal(sends, 0)
      const run = (selectedRevision = revision) =>
        dispatchQueuedSandboxShipments(
          db,
          dispatch,
          async () => ({ order: { reference: "reference" }, optionId: "2828" }),
          1,
          undefined,
          { id: "order", revision: selectedRevision }
        )
      assert.equal((await run(randomUUID())).selected, 0)
      assert.deepEqual(await run(), {
        selected: 1,
        dispatched: 0,
        rejected: 0,
        failed: 1,
      })
      assert.equal((await readSandboxShipment(db, "order")).state, "requested")
      assert.deepEqual(await run(), {
        selected: 1,
        dispatched: 1,
        rejected: 0,
        failed: 0,
      })
      assert.deepEqual(await run(), {
        selected: 0,
        dispatched: 0,
        rejected: 0,
        failed: 0,
      })
      const pending = await readSandboxShipment(db, "order")
      assert.equal(pending.state, "requested")
      assert.equal(pending.otoOrderId, "123")
      assert.ok(pending.checkedAt instanceof Date)
      assert.equal(sends, 1)
      assert.equal((await readSandboxShipmentProgress(db, "unrelated")).request, "queued")
      observation = {
        state: "searchingDriver",
        shipmentId: "shipment",
        tracking: "track",
        cancelled: false,
      }
      assert.deepEqual(await dispatch.syncPending(1), {
        selected: 1,
        checked: 1,
        failed: 0,
      })
      assert.deepEqual(await dispatch.syncPending(1), {
        selected: 1,
        checked: 1,
        failed: 0,
      })
      const [first, second] = await Promise.all([
        dispatch.start("order", { reference: "reference" }, "2828"),
        dispatch.start("order", { reference: "reference" }, "2828"),
      ])
      assert.equal(first.shipmentId, "shipment")
      assert.equal(second.shipmentId, "shipment")
      assert.equal(sends, 1)
      assert.equal(
        new TextDecoder().decode(await dispatch.label("order")),
        "%PDF-"
      )
      assert.equal((await dispatch.cancel("order")).state, "cancelled")
      assert.equal((await dispatch.cancel("order")).state, "cancelled")
      assert.equal(cancels, 1)
      assert.equal(await dispatch.label("order"), null)
    } finally {
      try {
        await db.dropDatabase()
      } finally {
        await client.close()
      }
    }
  }
)
