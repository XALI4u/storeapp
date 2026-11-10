import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { MongoClient } from "mongodb"
import { moneyFromMinor } from "@workspace/money"
import {
  createInventoryOperations,
  initializeInventory,
} from "@workspace/inventory/server"
import {
  createOrderService,
  initializeOrders,
  listOrdersNeedingSettlement,
} from "../src/server.ts"

const uri = process.env.MONGODB_TEST_URI
const live = { skip: !uri && "MONGODB_TEST_URI required" }
const start = new Date("2026-11-09T10:00:00Z")
const cutoff = new Date("2026-11-09T10:30:00Z")
const subject = { itemId: "item", variantId: "variant" }
const money = (minor) => moneyFromMinor(minor, "SAR")
const quote = {
  marketId: "market",
  lines: [
    {
      ...subject,
      offerId: "offer",
      name: "Ready item",
      mode: "ready",
      quantity: 1,
      unitPrice: money("1000"),
    },
  ],
  shipping: {
    provider: "oto",
    optionId: "carrier",
    amount: money("100"),
    destination: "test destination",
  },
  taxAdjustment: money("150"),
  total: money("1250"),
}
const payment = (reference, status = "captured") => ({
  provider: "moyasar",
  reference,
  status,
  amount: quote.total,
  captured: status === "captured" ? quote.total : money("0"),
  refunded: money("0"),
})

async function fixture(run) {
  assert.match(uri, /^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/?$/)
  const client = new MongoClient(uri)
  const db = client.db(`orders_test_${randomUUID().replaceAll("-", "")}`)
  let now = start
  try {
    await client.connect()
    await initializeInventory(db)
    await initializeOrders(db)
    const inventory = createInventoryOperations(db)
    const orders = createOrderService({ client, db, env: {}, clock: () => now })
    await inventory.setOnHand(subject, 1, null)
    await run({
      inventory,
      orders,
      db,
      at: (date) => {
        now = date
      },
    })
  } finally {
    try {
      await db.dropDatabase()
    } finally {
      await client.close()
    }
  }
}

test(
  "order and ready stock commit together, and replay returns the same order",
  live,
  () =>
    fixture(async ({ inventory, orders, db }) => {
      const submit = () =>
        orders.start("account", "operation", "moyasar", quote)
      const [left, right] = await Promise.all([submit(), submit()])
      assert.equal(left._id, right._id)
      assert.deepEqual(left.holdUntil, cutoff)
      assert.equal((await inventory.readStock(subject)).reserved, 1)
      await assert.rejects(
        orders.start("account", "operation", "other", quote),
        /ORDER_OPERATION_CONFLICT/
      )
      await assert.rejects(orders.start("other", "new", "moyasar", quote), {
        code: "unavailable",
      })
      assert.equal(await db.collection("orders").countDocuments(), 1)
      await orders.bindPayment(left._id, "payment")
      await orders.bindPayment(left._id, "payment")
      await assert.rejects(
        orders.bindPayment(left._id, "another"),
        /ORDER_PAYMENT_CONFLICT/
      )
      await assert.rejects(
        orders.applyPayment({ ...payment("payment"), amount: money("1251") }),
        /PAYMENT_MISMATCH/
      )
      assert.equal(
        await orders.applyPayment(payment("payment", "authorized")),
        "awaiting-payment"
      )
      assert.equal(await orders.applyPayment(payment("payment")), "paid")
      assert.equal(await orders.applyPayment(payment("payment")), "paid")
      assert.equal((await inventory.readStock(subject)).onHand, 0)
      assert.deepEqual(await listOrdersNeedingSettlement(db), {
        items: [],
        next: null,
      })
    })
)

test(
  "capture after expiry enters the merchant queue and preserves newly held stock",
  live,
  () =>
    fixture(async ({ inventory, orders, db, at }) => {
      const old = await orders.start("account", "old", "moyasar", quote)
      await orders.bindPayment(old._id, "late")
      at(cutoff)
      await orders.expireDueHolds(10)
      const next = await orders.start("another", "new", "moyasar", quote)
      assert.notEqual(old._id, next._id)
      assert.equal(
        await orders.applyPayment(payment("late")),
        "needs-settlement"
      )
      assert.equal(
        await orders.applyPayment(payment("late")),
        "needs-settlement"
      )
      assert.equal(
        await orders.applyPayment(payment("late", "failed")),
        "needs-settlement"
      )
      assert.deepEqual(
        (await db.collection("orders").findOne({ _id: old._id })).fulfillment,
        []
      )
      const stock = await inventory.readStock(subject)
      assert.equal(stock.onHand, 1)
      assert.equal(stock.reserved, 1)
      assert.deepEqual(await listOrdersNeedingSettlement(db), {
        items: [
          {
            id: old._id,
            provider: "moyasar",
            paymentReference: "late",
            total: quote.total,
            capturedAt: cutoff,
          },
        ],
        next: null,
      })
    })
)

test("late capture releases an unswept hold without consuming it", live, () =>
  fixture(async ({ inventory, orders, at }) => {
    const order = await orders.start("account", "unswept", "moyasar", quote)
    await orders.bindPayment(order._id, "unswept-payment")
    at(cutoff)
    assert.equal(
      await orders.applyPayment(payment("unswept-payment")),
      "needs-settlement"
    )
    const stock = await inventory.readStock(subject)
    assert.equal(stock.onHand, 1)
    assert.equal(stock.reserved, 0)
  })
)

test(
  "made-to-order does not reserve stock and awaits verified payment",
  live,
  () =>
    fixture(async ({ inventory, orders, db }) => {
      const order = await orders.start("account", "custom", "moyasar", {
        ...quote,
        lines: [{ ...quote.lines[0], mode: "made-to-order" }],
      })
      assert.equal(order.holdUntil, null)
      assert.equal((await inventory.readStock(subject)).reserved, 0)
      await orders.bindPayment(order._id, "custom-payment")
      assert.equal(await orders.applyPayment(payment("custom-payment")), "paid")
      assert.deepEqual(
        (await db.collection("orders").findOne({ _id: order._id })).fulfillment,
        [{ offerId: "offer", status: "awaiting-preparation" }]
      )
      assert.equal((await inventory.readStock(subject)).onHand, 1)
    })
)
