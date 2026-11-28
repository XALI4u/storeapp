import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { MongoClient } from "mongodb"
import { moneyFromMinor } from "@workspace/commerce/money"
import { createMoyasarSandbox, createMoyasarWebhook } from "@workspace/payments/moyasar"
import {
  createInventoryOperations,
  initializeInventory,
} from "@workspace/commerce/inventory/server"
import {
  createOrderService,
  initializeOrders,
  listOrders,
  listOrdersNeedingSettlement,
  readCustomerDownload,
  readCustomerDownloads,
} from "@workspace/commerce/orders/server"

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
    address: { country: "SA", city: "Jeddah", street: "Test address", postalCode: "23436" },
    carrier: "Test carrier",
    carrierCost: money("100"),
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

test("Moyasar sandbox checkout reserves stock, verifies webhook, and publishes the paid order", live, () =>
  fixture(async ({ inventory, orders, db }) => {
    const cartId = randomUUID()
    await db.collection("carts").insertOne({ _id: cartId, userId: "customer", revision: 1 })
    await db.collection("cartLines").insertOne({ cartId, offerId: "offer", quantity: 1 })
    const request = {
      revision: 1, locale: "ar", destination: quote.shipping.destination, total: quote.total,
      shippingOption: { provider: quote.shipping.provider, optionId: quote.shipping.optionId },
      quote: async () => ({ cartId, snapshot: { ...quote, adjustments: "sandbox" } }),
    }
    const order = await orders.startCheckout("customer", "moyasar", request)
    const replay = await orders.startCheckout("customer", "moyasar", request)
    assert.deepEqual(replay.snapshot.shipping, quote.shipping)
    await assert.rejects(
      orders.startCheckout("customer", "moyasar", { ...request, shippingOption: { provider: "oto", optionId: "another-carrier" } }),
      /ORDER_OPERATION_CONFLICT/
    )
    const reference = order.paymentReference
    assert.equal(replay.paymentReference, reference)
    assert.equal(await orders.checkoutOrder("another", "moyasar", reference), null)
    assert.equal((await listOrders(db)).items[0].status, "awaiting-payment")
    assert.equal((await inventory.readStock(subject)).reserved, 1)
    const intentId = randomUUID()
    const callbackUrl = "http://localhost:3000/ar/checkout?moyasar=" + reference
    let lookups = 0
    let status = "initiated"
    let amount = 1250
    const gateway = createMoyasarSandbox({
      secretKey: "sk_test_fixture",
      fetcher: async (url, init) => {
        assert.match(init.headers.authorization, /^Basic /)
        if (init.method === "POST") {
          assert.equal(url, "https://api.moyasar.com/v1/payment_intents")
          assert.deepEqual(JSON.parse(init.body), {
            amount: 1250, currency: "SAR", description: "Test order", callback_url: callbackUrl,
          })
          return Response.json({
            id: intentId, client_secret: "pi_secret_fixture", amount: 1250,
            currency: "SAR", callback_url: callbackUrl, status: "created",
          }, { status: 201 })
        }
        ++lookups
        assert.equal(url, "https://api.moyasar.com/v1/payments/" + reference)
        return Response.json({
          id: reference, status, amount, currency: "SAR",
          captured: 0, refunded: 0,
        })
      },
    })
    const intent = await gateway.createIntent({
      amount: 1250, currency: "SAR", description: "Test order", callbackUrl,
    })
    await orders.saveCheckoutIntent(order._id, intent.id)
    assert.equal((await orders.saveCheckoutIntent(order._id, randomUUID())).checkout.intentId, intentId)
    const secret = "fixture-webhook-secret"
    const webhook = createMoyasarWebhook({
      secret,
      reconcile: (event, signal) => orders.reconcileCheckoutEvent(gateway.reader, event, signal),
      verification: () => assert.fail("unexpected verification"),
    })
    const event = {
      id: randomUUID(), type: "payment_paid", live: false, secret_token: secret,
      data: { id: reference, amount: 1 },
    }
    const deliver = (overrides = {}) => webhook(new Request("http://localhost/api/payments/moyasar", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...event, ...overrides }),
    }))
    assert.equal((await deliver({ secret_token: "wrong" })).status, 401)
    assert.equal((await deliver({ live: true })).status, 204)
    assert.equal(lookups, 0)
    assert.equal((await deliver()).status, 503)
    status = "paid"
    amount = 1
    assert.equal((await deliver()).status, 503)
    assert.equal((await db.collection("orderPaymentEvents").countDocuments()), 0)
    amount = 1250
    const [accepted, verified] = await Promise.all([
      deliver(),
      orders.reconcilePayment(gateway.reader, reference),
    ])
    assert.equal(accepted.status, 204)
    assert.equal(verified, "paid")
    assert.equal((await deliver()).status, 204)
    assert.equal(lookups, 4)
    assert.equal(await db.collection("orderPaymentEvents").countDocuments(), 1)
    const [listed] = (await listOrders(db)).items
    assert.equal(listed.reference, reference)
    assert.equal(listed.status, "paid")
    assert.equal((await listOrders(db, undefined, "paid")).items[0].id, listed.id)
    assert.deepEqual(await listOrders(db, undefined, "payment-failed"), { items: [], next: null })
    assert.equal(listed.sandbox, true)
    assert.equal((await inventory.readStock(subject)).onHand, 0)
    assert.equal(await db.collection("cartLines").countDocuments({ cartId }), 0)
    assert.equal((await db.collection("carts").findOne({ _id: cartId })).revision, 2)
  })
)

test("failed checkout releases inventory and permits a fresh attempt without deleting the cart", live, () =>
  fixture(async ({ inventory, orders, db }) => {
    const cartId = randomUUID()
    await db.collection("carts").insertOne({ _id: cartId, userId: "customer", revision: 1 })
    await db.collection("cartLines").insertOne({ cartId, offerId: "offer", quantity: 1 })
    const request = {
      revision: 1, locale: "ar", destination: quote.shipping.destination, total: quote.total,
      quote: async () => ({ cartId, snapshot: { ...quote, adjustments: "sandbox" } }),
    }
    const order = await orders.startCheckout("customer", "moyasar", request)
    const reference = order.paymentReference
    await orders.reconcileCheckoutEvent(
      { id: "moyasar", read: async () => payment(reference, "failed") },
      { id: randomUUID(), reference, expected: "failed" },
    )
    assert.equal((await listOrders(db)).items[0].status, "payment-failed")
    assert.equal((await inventory.readStock(subject)).reserved, 0)
    assert.equal(await db.collection("cartLines").countDocuments({ cartId }), 1)
    const cart = await db.collection("carts").findOne({ _id: cartId })
    const next = await orders.startCheckout("customer", "moyasar", { ...request, revision: cart.revision })
    assert.notEqual(next.paymentReference, reference)
    await orders.reconcileCheckoutEvent(
      { id: "moyasar", read: async () => payment(reference) },
      { id: randomUUID(), reference, expected: "captured" },
    )
    assert.equal((await listOrdersNeedingSettlement(db)).items[0].paymentReference, reference)
    assert.equal((await inventory.readStock(subject)).reserved, 1)
    assert.equal(await db.collection("cartLines").countDocuments({ cartId }), 1)
  })
)

test("an edited cart resumes the active checkout instead of reserving or starting another payment", live, () =>
  fixture(async ({ inventory, orders, db }) => {
    const cartId = randomUUID()
    const checkout = {
      revision: 1, locale: "ar", destination: quote.shipping.destination, total: quote.total,
      quote: async () => ({ cartId, snapshot: { ...quote, adjustments: "sandbox" } }),
    }
    const first = await orders.startCheckout("customer", "moyasar", checkout)
    const intentId = randomUUID()
    await orders.saveCheckoutIntent(first._id, intentId)
    const resumed = await orders.startCheckout("customer", "moyasar", {
      ...checkout, revision: 2, destination: "new address",
    })
    assert.equal(resumed.paymentReference, first.paymentReference)
    assert.equal(resumed.checkout.intentId, intentId)
    assert.equal(resumed.checkout.revision, 1)
    assert.equal(await db.collection("orders").countDocuments(), 1)
    assert.equal((await inventory.readStock(subject)).reserved, 1)
  })
)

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
      observe: (value) =>
        orders.reconcilePayment(
          { id: value.provider, read: async () => value },
          value.reference
        ),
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

test("a paid digital order grants the buyer the sold file version without a shipping record or stock hold", live, () =>
  fixture(async ({ orders, inventory, observe, db }) => {
    const item = { ...quote.lines[0], mode: "digital", digitalFile: { id: randomUUID(), name: "guide.pdf", byteLength: 123 } }
    const { shipping, ...base } = quote
    const snapshot = { ...base, lines: [item], total: money("1150") }
    const order = await orders.start("buyer", "download", "moyasar", snapshot)
    assert.equal(order.holdUntil, null)
    assert.equal(order.snapshot.shipping, undefined)
    assert.equal(await readCustomerDownload(db, "buyer", order._id, item.offerId), null)
    await orders.bindPayment(order._id, "digital-payment")
    const confirmation = { ...payment("digital-payment"), amount: snapshot.total, captured: snapshot.total }
    assert.equal(await observe(confirmation), "paid")
    assert.equal(await observe(confirmation), "paid")
    assert.equal(await readCustomerDownload(db, "other", order._id, item.offerId), null)
    assert.deepEqual(await readCustomerDownload(db, "buyer", order._id, item.offerId), item.digitalFile)
    const list = await readCustomerDownloads(db, "buyer")
    assert.deepEqual(list.items, [{ orderId: order._id, offerId: item.offerId, title: item.name, fileName: "guide.pdf" }])
    assert.deepEqual((await db.collection("orders").findOne({ _id: order._id })).fulfillment, [
      { offerId: item.offerId, status: "download-ready" },
    ])
    assert.equal((await inventory.readStock(subject)).onHand, 1)
    await assert.rejects(orders.start("buyer", "wrong", "moyasar", { ...snapshot, shipping }), /INVALID_ORDER_DELIVERY/)
  })
)

test("concurrent Checkout gateway selection keeps one hold and creates one hosted session claim", live, () =>
  fixture(async ({ orders, inventory, db }) => {
    const cartId = randomUUID()
    await db.collection("carts").insertOne({ _id: cartId, userId: "buyer", revision: 1 })
    const request = {
      revision: 1, locale: "ar", destination: quote.shipping.destination, total: quote.total,
      quote: async (session) => {
        await db.collection("carts").updateOne({ _id: cartId }, { $inc: { referenceRevision: 1 } }, { session })
        return { cartId, snapshot: { ...quote, adjustments: "sandbox" } }
      },
    }
    const [stripe, tabby] = await Promise.all([
      orders.startCheckout("buyer", "stripe", request),
      orders.startCheckout("buyer", "tabby", request),
    ])
    assert.equal(stripe._id, tabby._id)
    assert.equal((await inventory.readStock(subject)).reserved, 1)
    const claims = await Promise.all([
      orders.claimHostedCheckout(stripe._id, stripe.provider),
      orders.claimHostedCheckout(stripe._id, stripe.provider),
    ])
    assert.equal(claims.filter(Boolean).length, 1)
    assert.equal(await orders.checkoutOrder("another", undefined, stripe._id), null)
    const bound = await orders.saveHostedCheckout(stripe._id, stripe.provider, "external-reference", "https://example.test/session")
    assert.equal(bound.paymentReference, "external-reference")
    assert.equal((await orders.checkoutOrder("buyer", undefined, stripe._id)).paymentReference, "external-reference")
  })
)

test("an unused expired Moyasar intent releases a digital cart for Stripe without clearing its lines", live, () =>
  fixture(async ({ orders, db }) => {
    const cartId = randomUUID()
    const carts = db.collection("carts")
    const { shipping, ...base } = quote
    const snapshot = {
      ...base,
      adjustments: "sandbox",
      total: money("1150"),
      lines: [{ ...quote.lines[0], mode: "digital", digitalFile: { id: randomUUID(), name: "guide.pdf", byteLength: 123 } }],
    }
    await carts.insertOne({ _id: cartId, userId: "buyer", revision: 1 })
    await db.collection("cartLines").insertOne({ cartId })
    const request = {
      revision: 1, locale: "ar", total: snapshot.total,
      quote: async (session) => {
        await carts.updateOne({ _id: cartId }, { $inc: { referenceRevision: 1 } }, { session })
        return { cartId, snapshot }
      },
    }
    const order = await orders.startCheckout("buyer", "moyasar", request)
    const intentId = randomUUID()
    await orders.saveCheckoutIntent(order._id, intentId)
    const inspect = async (id, total) => {
      assert.equal(id, intentId)
      assert.deepEqual(total, snapshot.total)
      return "closed"
    }
    assert.equal(await orders.closeDigitalMoyasarCheckout("another", order.paymentReference, inspect), "changed")
    assert.equal(await orders.closeDigitalMoyasarCheckout("buyer", order.paymentReference, async () => "fulfilled"), "fulfilled")
    assert.equal((await orders.startCheckout("buyer", "stripe", request))._id, order._id)
    assert.equal(await orders.closeDigitalMoyasarCheckout("buyer", order.paymentReference, inspect), "closed")
    assert.equal(await orders.closeDigitalMoyasarCheckout("buyer", order.paymentReference, inspect), "changed")
    assert.equal((await carts.findOne({ _id: cartId })).revision, 2)
    assert.equal(await db.collection("cartLines").countDocuments({ cartId }), 1)
    const stripe = await orders.startCheckout("buyer", "stripe", { ...request, revision: 2 })
    assert.equal(stripe.provider, "stripe")
    assert.equal(await orders.claimHostedCheckout(stripe._id, "stripe").then(Boolean), true)
  })
)

test("Stripe can reserve the cart after an older Moyasar hold expires before the worker runs", live, () =>
  fixture(async ({ orders, inventory, observe, db, at }) => {
    const cartId = randomUUID()
    const carts = db.collection("carts")
    await carts.insertOne({ _id: cartId, userId: "buyer", revision: 1 })
    const request = {
      revision: 1, locale: "ar", destination: quote.shipping.destination, total: quote.total,
      quote: async (session) => {
        await carts.updateOne({ _id: cartId }, { $inc: { referenceRevision: 1 } }, { session })
        return { cartId, snapshot: { ...quote, adjustments: "sandbox" } }
      },
    }
    const previous = await orders.startCheckout("buyer", "moyasar", request)
    await carts.updateOne({ _id: cartId }, { $inc: { revision: 1 } })
    const edited = { ...request, revision: 2 }
    assert.equal((await orders.startCheckout("buyer", "stripe", edited))._id, previous._id)

    at(cutoff)
    const stripe = await orders.startCheckout("buyer", "stripe", edited)
    assert.equal(stripe.provider, "stripe")
    assert.notEqual(stripe._id, previous._id)
    assert.equal((await inventory.readStock(subject)).reserved, 1)
    assert.equal((await orders.checkoutOrder("buyer", "moyasar", previous.paymentReference)).status, "expired")
    assert.equal(await observe(payment(previous.paymentReference)), "needs-settlement")
    assert.equal((await orders.checkoutOrder("buyer", "stripe", stripe._id)).status, "awaiting-payment")

    at(stripe.holdUntil)
    assert.equal((await orders.startCheckout("buyer", "stripe", edited)).status, "expired")
    assert.equal((await carts.findOne({ _id: cartId })).revision, 3)
    assert.equal((await inventory.readStock(subject)).reserved, 0)
  })
)

test(
  "order and ready stock commit together, and replay returns the same order",
  live,
  () =>
    fixture(async ({ inventory, orders, observe, db }) => {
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
        name: "InventoryError",
        code: "unavailable",
      })
      assert.equal(await db.collection("orders").countDocuments(), 1)
      await assert.rejects(
        orders.reconcilePayment(
          {
            id: "moyasar",
            read: async () =>
              assert.fail("Unbound references must not call the provider"),
          },
          "unknown"
        ),
        /ORDER_PAYMENT_NOT_FOUND/
      )
      await orders.bindPayment(left._id, "payment")
      await orders.bindPayment(left._id, "payment")
      await assert.rejects(
        orders.bindPayment(left._id, "another"),
        /ORDER_PAYMENT_CONFLICT/
      )
      await assert.rejects(
        orders.reconcilePayment(
          { id: "moyasar", read: async () => payment("another") },
          "payment"
        ),
        /PAYMENT_MISMATCH/
      )
      await assert.rejects(
        orders.reconcilePayment(
          {
            id: "moyasar",
            read: async () => {
              throw new Error("PROVIDER_OFFLINE")
            },
          },
          "payment"
        ),
        /PROVIDER_OFFLINE/
      )
      assert.equal((await inventory.readStock(subject)).reserved, 1)
      await assert.rejects(
        observe({ ...payment("payment"), amount: money("1251") }),
        /PAYMENT_MISMATCH/
      )
      assert.equal(
        await observe(payment("payment", "authorized")),
        "awaiting-payment"
      )
      assert.equal(await observe(payment("payment")), "paid")
      assert.equal(await observe(payment("payment")), "paid")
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
    fixture(async ({ inventory, orders, observe, db, at }) => {
      const old = await orders.start("account", "old", "moyasar", { ...quote, adjustments: "sandbox" })
      await orders.bindPayment(old._id, "late")
      at(cutoff)
      assert.deepEqual(await orders.expireDueHolds(10), { selected: 1, released: 1 })
      assert.deepEqual(await orders.expireDueHolds(10), { selected: 0, released: 0 })
      const next = await orders.start("another", "new", "moyasar", quote)
      assert.notEqual(old._id, next._id)
      const offline = await orders.reconcileSandboxPayments(
        { id: "moyasar", read: async () => { throw new DOMException("Interrupted", "TimeoutError") } },
        { limit: 10, since: start }
      )
      assert.equal(offline.failed, 1)
      assert.deepEqual(
        await orders.reconcileSandboxPayments(
          { id: "moyasar", read: async (reference) => payment(reference) },
          { limit: 10, since: start }
        ),
        { selected: 1, checked: 1, notFound: 0, failed: 0, paid: 0, needsSettlement: 1 }
      )
      assert.equal(await observe(payment("late")), "needs-settlement")
      assert.equal((await orders.reconcileSandboxPayments(
        { id: "moyasar", read: async (reference) => payment(reference) },
        { limit: 10, since: start }
      )).selected, 0)
      assert.equal(await observe(payment("late", "failed")), "needs-settlement")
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
  fixture(async ({ inventory, orders, observe, at }) => {
    const order = await orders.start("account", "unswept", "moyasar", quote)
    await orders.bindPayment(order._id, "unswept-payment")
    at(cutoff)
    assert.equal(await observe(payment("unswept-payment")), "needs-settlement")
    const stock = await inventory.readStock(subject)
    assert.equal(stock.onHand, 1)
    assert.equal(stock.reserved, 0)
  })
)

test("scheduled Stripe order reconciliation recovers a disconnected lookup and settles stock once", live, () =>
  fixture(async ({ inventory, orders, db }) => {
    const order = await orders.start("buyer", "stripe-job", "stripe", { ...quote, adjustments: "sandbox" })
    await orders.bindPayment(order._id, "cs_test_scheduled")
    let offline = true
    const reader = {
      id: "stripe",
      async read(reference) {
        if (offline) throw new DOMException("Interrupted", "TimeoutError")
        return { ...payment(reference), provider: "stripe" }
      },
    }
    const batch = { limit: 10, since: start }
    assert.equal((await orders.reconcileSandboxPayments(reader, batch)).failed, 1)
    assert.equal((await inventory.readStock(subject)).reserved, 1)
    offline = false
    assert.equal((await orders.reconcileSandboxPayments(reader, batch)).paid, 1)
    assert.equal((await orders.reconcileSandboxPayments(reader, batch)).selected, 0)
    assert.equal((await inventory.readStock(subject)).onHand, 0)
    assert.equal((await db.collection("orders").findOne({ _id: order._id })).fulfillment.length, 1)
  })
)

test("Tabby only requests capture with a current hold and sends a late confirmation to review", live, () =>
  fixture(async ({ inventory, orders, db, at }) => {
    const quoteInSandbox = { ...quote, adjustments: "sandbox" }
    const old = await orders.start("account", "old-tabby", "tabby", quoteInSandbox)
    await orders.bindPayment(old._id, "old-tabby")
    at(cutoff)
    const confirmation = (reference, status) => ({ ...payment(reference, status), provider: "tabby" })
    const expired = {
      id: "tabby",
      read: async () => confirmation("old-tabby", "authorized"),
      capture: async () => assert.fail("An expired hold cannot start capture"),
    }
    const expiredEvent = { id: "old-tabby:authorized", reference: "old-tabby" }
    assert.equal(await orders.reconcileSandboxAuthorization(expired, expiredEvent), true)
    assert.deepEqual(await orders.expireDueHolds(1), { selected: 1, released: 1 })
    const order = await orders.start("account", "tabby", "tabby", quoteInSandbox)
    await orders.bindPayment(order._id, "tabby")
    const deadline = order.holdUntil
    let captures = 0
    const gateway = {
      id: "tabby",
      async read() {
        return confirmation("tabby", captures ? "captured" : "authorized")
      },
      async capture(reference, amounts) {
        assert.equal(reference, "tabby")
        assert.deepEqual(amounts, {
          total: quote.total,
          shipping: quote.shipping.amount,
          tax: quote.taxAdjustment,
        })
        captures++
        at(deadline)
        throw new Error("Provider committed but the response was interrupted")
      },
    }
    const event = { id: "tabby:authorized", reference: "tabby" }
    assert.equal(await orders.reconcileSandboxAuthorization(gateway, event), true)
    assert.equal(await orders.reconcileSandboxAuthorization(gateway, event), true)
    assert.equal(captures, 1)
    assert.equal(await db.collection("orderPaymentEvents").countDocuments(), 1)
    const result = await db.collection("orders").findOne({ _id: order._id })
    assert.equal(result.status, "needs-settlement")
    assert.deepEqual(result.fulfillment, [])
    assert.equal((await inventory.readStock(subject)).onHand, 1)
    assert.equal((await inventory.readStock(subject)).reserved, 0)
  })
)

test(
  "made-to-order does not reserve stock and awaits verified payment",
  live,
  () =>
    fixture(async ({ inventory, orders, observe, db }) => {
      const order = await orders.start("account", "custom", "moyasar", {
        ...quote,
        lines: [{ ...quote.lines[0], mode: "made-to-order" }],
      })
      assert.equal(order.holdUntil, null)
      assert.equal((await inventory.readStock(subject)).reserved, 0)
      await orders.bindPayment(order._id, "custom-payment")
      assert.equal(await observe(payment("custom-payment")), "paid")
      assert.deepEqual(
        (await db.collection("orders").findOne({ _id: order._id })).fulfillment,
        [{ offerId: "offer", status: "awaiting-preparation" }]
      )
      assert.equal((await inventory.readStock(subject)).onHand, 1)
    })
)
