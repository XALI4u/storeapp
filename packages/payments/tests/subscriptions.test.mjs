import assert from "node:assert/strict"
import { createHmac, randomUUID } from "node:crypto"
import test from "node:test"
import { MongoClient } from "mongodb"
import { moneyFromMinor } from "@workspace/commerce/money"
import {
  createStripeBillingReader,
  readStripeSubscriptionCheckout,
  readStripeSubscriptionRenewal,
  updateStripeSubscriptionRenewal,
} from "@workspace/payments/stripe-billing"
import { createStripeSandboxWebhook } from "@workspace/payments/stripe-webhook"
import {
  applySubscriptionObservation,
  beginSubscription,
  changeSubscriptionRenewal,
  claimSubscriptionReturnCheck,
  initializeSubscriptions,
  readCustomerSubscriptions,
  readCustomerSubscriptionDetails,
  readSubscriptionReturn,
  reconcileSandboxStripeSubscriptions,
  readPendingSubscriptionCheckout,
  listPublishedSubscriptionServices,
  listSubscriptionServices,
  migrateSubscriptionServices,
  saveSubscriptionPlan,
  saveSubscriptionCheckout,
  saveSubscriptionService,
} from "@workspace/commerce/orders/subscriptions"

const uri = process.env.MONGODB_TEST_URI
const live = { skip: !uri && "MONGODB_TEST_URI required" }
const cents = (amount) => moneyFromMinor(amount, "SAR")
const price = cents("2500")
const at = (iso) => new Date(iso)
const month1 = at("2026-10-01")
const month2 = at("2026-11-01")
const month3 = at("2026-12-01")
const secret = "whsec_subscription_fixture"

async function readCustomerSubscription(db, accountId) {
  return (await readCustomerSubscriptions(db, accountId))[0] ?? null
}

async function readSubscriptionAccess(db, accountId, locale, now) {
  return (
    (await readCustomerSubscriptionDetails(db, accountId, locale, now))[0]
      ?.content ?? null
  )
}

test(
  "monthly payments govern account access and reconcile repeats, failures, and cancellation",
  live,
  async () => {
    assert.ok(
      ["localhost", "127.0.0.1", "[::1]"].includes(new URL(uri).hostname)
    )
    const client = new MongoClient(uri)
    const db = client.db(
      "subscription_test_" + randomUUID().replaceAll("-", "")
    )
    try {
      await initializeSubscriptions(db)
      const content = "Private member article"
      const serviceId = await saveSubscriptionService(db, {
        id: null,
        revision: 0,
        names: { en: "Community" },
      })
      const planId = await saveSubscriptionPlan(
        db,
        { serviceId, planId: null, revision: 1 },
        {
          price,
          published: true,
          translations: {
            en: { name: "Membership", description: "Monthly", content },
          },
        }
      )
      const buyer = {
        accountId: "buyer",
        email: "buyer@example.test",
        gateway: "stripe",
        locale: "en",
        revision: 1,
        serviceId,
        planId,
      }
      const [first, parallel] = await Promise.all([
        beginSubscription(db, buyer),
        beginSubscription(db, buyer),
      ])
      assert.equal(first._id, parallel._id)
      assert.equal(
        await readSubscriptionAccess(db, buyer.accountId, "en", month1),
        null
      )
      const stripeSubscription = {
        id: "sub_fixture",
        object: "subscription",
        livemode: false,
        status: "active",
        metadata: { store_subscription_id: first._id },
        items: { data: [{ current_period_end: +month2 / 1000 }] },
      }
      const invoice = (id, from, until, status, amount = 2500) => ({
        id,
        status,
        livemode: false,
        object: "invoice",
        amount_paid: status === "paid" ? amount : 0,
        currency: "sar",
        billing_reason:
          id === "in_first" ? "subscription_create" : "subscription_cycle",
        parent: {
          subscription_details: { subscription: stripeSubscription.id },
        },
        lines: {
          has_more: false,
          data: [
            {
              amount,
              currency: "sar",
              parent: {
                subscription_item_details: {
                  subscription: stripeSubscription.id,
                  proration: false,
                },
              },
              period: { start: +from / 1000, end: +until / 1000 },
            },
          ],
        },
      })
      const invoices = new Map([
        ["in_first", invoice("in_first", month1, month2, "paid")],
        ["in_second", invoice("in_second", month2, month3, "open")],
        ["in_wrong", invoice("in_wrong", month2, month3, "paid", 4000)],
      ])
      let session = {
        id: "cs_test_subscription",
        object: "checkout.session",
        mode: "subscription",
        livemode: false,
        client_reference_id: first._id,
        currency: "sar",
        amount_total: 2500,
        status: "complete",
        payment_status: "paid",
        invoice: "in_first",
        subscription: stripeSubscription.id,
      }
      const config = {
        secretKey: "sk_test_fixture",
        fetcher: async (url, init) => {
          assert.equal(init.method ?? "GET", "GET")
          const key = url.split("/").at(-1)
          return Response.json(
            key === session.id
              ? session
              : key === stripeSubscription.id
                ? stripeSubscription
                : invoices.get(key)
          )
        },
      }
      const read = createStripeBillingReader(config)
      await saveSubscriptionCheckout(db, first._id, "stripe", {
        reference: session.id,
        url: "https://checkout.stripe.com/c/pay/cs_test_subscription",
      })
      const lease = new Date(Date.now() + 10_000)
      assert.equal(
        await readSubscriptionReturn(db, "different-account", first._id),
        null
      )
      assert.equal(
        await claimSubscriptionReturnCheck(
          db,
          "different-account",
          first._id,
          lease
        ),
        null
      )
      const claims = await Promise.all([
        claimSubscriptionReturnCheck(db, buyer.accountId, first._id, lease),
        claimSubscriptionReturnCheck(db, buyer.accountId, first._id, lease),
      ])
      assert.equal(claims.filter(Boolean).length, 1)
      const verifiedCheckout = () =>
        readStripeSubscriptionCheckout(
          config,
          { id: first._id, reference: session.id, price },
          AbortSignal.timeout(1000)
        )
      const due = await readStripeSubscriptionRenewal(
        {
          ...config,
          fetcher: async (url, init) =>
            url.endsWith("/" + stripeSubscription.id)
              ? Response.json({
                  ...stripeSubscription,
                  latest_invoice: "in_first",
                })
              : config.fetcher(url, init),
        },
        { id: first._id, reference: stripeSubscription.id },
        AbortSignal.timeout(1000)
      )
      assert.equal(due.paid.reference, "in_first")
      assert.equal((await verifiedCheckout()).paid.reference, "in_first")
      session = { ...session, payment_status: "unpaid" }
      assert.equal(await verifiedCheckout(), null)
      session = { ...session, status: "expired" }
      assert.equal(await verifiedCheckout(), "expired")
      session = {
        ...session,
        status: "complete",
        payment_status: "paid",
        amount_total: 2501,
      }
      await assert.rejects(
        verifiedCheckout,
        /INVALID_STRIPE_SUBSCRIPTION_CHECKOUT/
      )
      session = {
        ...session,
        amount_total: 2500,
        client_reference_id: randomUUID(),
      }
      await assert.rejects(
        verifiedCheckout,
        /INVALID_STRIPE_SUBSCRIPTION_CHECKOUT/
      )
      session = { ...session, client_reference_id: first._id }
      const webhook = createStripeSandboxWebhook({
        secret,
        reconcile: async () => {
          throw new Error("Subscription events must use Billing")
        },
        reconcileSubscription: async (event, signal) => {
          const observation = await read(event, signal)
          return applySubscriptionObservation(db, observation)
        },
      })
      const emit = async (type, object, time) => {
        const raw = JSON.stringify({
          id: "evt_fixture",
          object: "event",
          livemode: false,
          type,
          created: +time / 1000,
          data: { object },
        })
        const timestamp = Math.floor(Date.now() / 1000)
        const hash = createHmac("sha256", secret)
          .update(timestamp + "." + raw)
          .digest("hex")
        return (
          await webhook(
            new Request("http://localhost", {
              method: "POST",
              body: raw,
              headers: { "stripe-signature": "t=" + timestamp + ",v1=" + hash },
            })
          )
        ).status
      }
      assert.equal(
        await emit("customer.subscription.updated", stripeSubscription, month1),
        204
      )
      assert.equal(
        await readSubscriptionAccess(db, buyer.accountId, "en", month1),
        null
      )
      const checkoutObservation = await verifiedCheckout()
      const [accepted, reconciled] = await Promise.all([
        emit("invoice.paid", invoices.get("in_first"), month1),
        applySubscriptionObservation(db, {
          ...checkoutObservation,
          at: month1,
        }),
      ])
      assert.equal(accepted, 204)
      assert.equal(reconciled, true)
      assert.equal(
        await db
          .collection("subscriptionPayments")
          .countDocuments({ subscriptionId: first._id }),
        1
      )
      assert.equal(
        await emit("invoice.paid", invoices.get("in_first"), month1),
        204
      )
      assert.equal(
        await readSubscriptionAccess(db, buyer.accountId, "en", month1),
        content
      )
      assert.equal(
        await readSubscriptionAccess(db, "different-account", "en", month1),
        null
      )
      assert.equal(
        (
          await readCustomerSubscription(db, buyer.accountId)
        ).nextPaymentAt.toISOString(),
        month2.toISOString()
      )

      stripeSubscription.status = "past_due"
      stripeSubscription.items.data[0].current_period_end = +month3 / 1000
      assert.equal(
        await emit("invoice.payment_failed", invoices.get("in_second"), month2),
        204
      )
      assert.equal(
        await readSubscriptionAccess(db, buyer.accountId, "en", month2),
        null
      )
      assert.deepEqual(
        (await readCustomerSubscription(db, buyer.accountId)).nextPaymentAt,
        month2
      )
      assert.equal(
        await emit("invoice.paid", invoices.get("in_wrong"), month2),
        503
      )
      assert.equal(
        await readSubscriptionAccess(db, buyer.accountId, "en", month2),
        null
      )

      stripeSubscription.status = "active"
      invoices.set("in_second", invoice("in_second", month2, month3, "paid"))
      assert.equal(
        await emit("invoice.paid", invoices.get("in_second"), month2),
        204
      )
      const renewed = await readCustomerSubscription(db, buyer.accountId)
      assert.deepEqual(renewed.paidUntil, month3)
      assert.deepEqual(renewed.nextPaymentAt, month3)
      assert.equal(
        await readSubscriptionAccess(db, buyer.accountId, "en", month2),
        content
      )
      assert.equal(
        await db.collection("subscriptionPayments").countDocuments(),
        2
      )

      const mutations = []
      const update = (input) =>
        updateStripeSubscriptionRenewal(
          {
            secretKey: "sk_test_fixture",
            fetcher: async (url, init) => {
              assert.ok(url.endsWith("/subscriptions/" + stripeSubscription.id))
              if (init.method === "POST") {
                mutations.push(init.body.toString())
                if (init.body.has("pause_collection[behavior]"))
                  stripeSubscription.pause_collection = {
                    behavior: init.body.get("pause_collection[behavior]"),
                  }
                if (init.body.get("pause_collection") === "")
                  stripeSubscription.pause_collection = null
                if (init.body.get("cancel_at_period_end") === "true")
                  stripeSubscription.cancel_at_period_end = true
              }
              return Response.json(stripeSubscription)
            },
          },
          input
        )
      const change = (command, accountId) =>
        changeSubscriptionRenewal(
          db,
          { id: first._id, accountId, change: command },
          update
        )
      assert.equal(await change("pause", "different-account"), false)
      assert.equal(mutations.length, 0)
      assert.equal(await change("pause", buyer.accountId), true)
      assert.equal(
        (await readCustomerSubscription(db, buyer.accountId)).state,
        "paused"
      )
      assert.equal(
        (await readCustomerSubscription(db, buyer.accountId)).nextPaymentAt,
        undefined
      )
      assert.equal(
        await readSubscriptionAccess(db, buyer.accountId, "en", month2),
        content
      )
      assert.equal(
        await readSubscriptionAccess(db, buyer.accountId, "en", month3),
        null
      )
      assert.equal(await change("resume", buyer.accountId), true)
      assert.deepEqual(
        (await readCustomerSubscription(db, buyer.accountId)).nextPaymentAt,
        month3
      )
      assert.equal(await change("cancel"), true)
      assert.deepEqual(
        mutations.map((value) => [...new URLSearchParams(value)]),
        [
          [["pause_collection[behavior]", "void"]],
          [["pause_collection", ""]],
          [["cancel_at_period_end", "true"]],
        ]
      )
      assert.equal(
        await emit("invoice.paid", invoices.get("in_first"), month1),
        204
      )
      const ending = await readCustomerSubscription(db, buyer.accountId)
      assert.equal(ending.state, "ending")
      assert.equal(ending.nextPaymentAt, undefined)
      assert.deepEqual(ending.paidUntil, month3)
      assert.equal(
        await readSubscriptionAccess(
          db,
          buyer.accountId,
          "en",
          at("2026-11-30")
        ),
        content
      )
      assert.equal(
        await readSubscriptionAccess(db, buyer.accountId, "en", month3),
        null
      )
      const different = await beginSubscription(db, {
        ...buyer,
        accountId: "other",
        gateway: "different-gateway",
      })
      assert.equal(different.gateway, "different-gateway")
    } finally {
      await db.dropDatabase()
      await client.close()
    }
  }
)

test(
  "migrates paid memberships and enforces published and customer limits per service",
  live,
  async () => {
    assert.ok(
      ["localhost", "127.0.0.1", "[::1]"].includes(new URL(uri).hostname)
    )
    const client = new MongoClient(uri)
    const db = client.db(
      "subscription_test_" + randomUUID().replaceAll("-", "")
    )
    try {
      const accountId = "buyer"
      const legacyId = randomUUID()
      const subscriptions = db.collection("subscriptions")
      const payments = db.collection("subscriptionPayments")
      await subscriptions.createIndex(
        { accountId: 1 },
        {
          name: "subscription_open_account",
          unique: true,
          partialFilterExpression: { closed: { $eq: false } },
        }
      )
      await db.collection("subscriptionPlans").insertOne({
        _id: "monthly",
        revision: 4,
        price,
        translations: {
          en: { name: "Original", description: "", content: "Legacy content" },
        },
      })
      const legacy = {
        _id: legacyId,
        accountId,
        locale: "en",
        email: "test@example.test",
        gateway: "stripe",
        providerReference: "sub_legacy",
        createdAt: month1,
        paidUntil: month3,
        nextPaymentAt: month3,
        price,
        closed: false,
        state: "active",
        name: "Original",
      }
      const payment = {
        _id: "stripe:in_legacy",
        subscriptionId: legacyId,
        from: month1,
        until: month3,
        price,
      }
      await subscriptions.insertOne(legacy)
      await payments.insertOne(payment)

      assert.equal(await migrateSubscriptionServices(db), 1)
      assert.equal(await migrateSubscriptionServices(db), 0)
      assert.deepEqual(await subscriptions.findOne({ _id: legacyId }), {
        ...legacy,
        serviceId: "monthly",
        planId: "monthly",
      })
      assert.deepEqual(await payments.findOne({ _id: payment._id }), payment)
      assert.equal(
        await readSubscriptionAccess(db, accountId, "en", month2),
        "Legacy content"
      )

      const save = (serviceId, revision, name, published, planId = null) =>
        saveSubscriptionPlan(
          db,
          { serviceId, planId, revision },
          {
            price,
            published,
            translations: {
              en: { name, description: "Public", content: "Private " + name },
            },
          }
        )
      const second = await save("monthly", 1, "Second", true)
      const results = await Promise.allSettled([
        save("monthly", 2, "Third", true),
        save("monthly", 2, "Competing plan", true),
      ])
      assert.equal(
        results.filter((result) => result.status === "fulfilled").length,
        1
      )
      assert.equal(
        results.filter((result) => result.status === "rejected").length,
        1
      )
      await assert.rejects(
        save("monthly", 3, "Fourth", true),
        /SUBSCRIPTION_PLAN_LIMIT/
      )
      const draft = await save("monthly", 3, "Draft", false)

      const otherId = await saveSubscriptionService(db, {
        id: null,
        revision: 0,
        names: { en: "Other service" },
      })
      const selections = [
        await save(otherId, 1, "Other plan", true),
        await save(otherId, 2, "Alternative", true),
      ]
      const start = {
        accountId,
        email: legacy.email,
        locale: "en",
        gateway: "stripe",
        revision: 1,
      }
      await assert.rejects(
        beginSubscription(db, {
          ...start,
          serviceId: "monthly",
          planId: second,
        }),
        /SUBSCRIPTION_SERVICE_OCCUPIED/
      )
      await assert.rejects(
        beginSubscription(db, {
          ...start,
          serviceId: "monthly",
          planId: draft,
        }),
        /SUBSCRIPTION_PLAN_CONFLICT/
      )
      await assert.rejects(
        beginSubscription(db, { ...start, serviceId: otherId, planId: second }),
        /SUBSCRIPTION_PLAN_CONFLICT/
      )
      const checkouts = await Promise.allSettled(
        selections.map((planId) =>
          beginSubscription(db, { ...start, serviceId: otherId, planId })
        )
      )
      const successes = checkouts.filter(
        (result) => result.status === "fulfilled"
      )
      assert.equal(successes.length, 1)
      const pending = successes[0].value
      const checkout = {
        reference: "cs_test_fixture",
        url: "https://checkout.stripe.com/c/pay/cs_test_fixture",
      }
      await saveSubscriptionCheckout(db, pending._id, "stripe", checkout)
      assert.deepEqual(
        await readPendingSubscriptionCheckout(db, accountId, pending._id),
        checkout
      )
      assert.equal(
        await readPendingSubscriptionCheckout(db, "visitor", pending._id),
        null
      )
      assert.equal(
        checkouts.find((result) => result.status === "rejected").reason.message,
        "SUBSCRIPTION_SERVICE_OCCUPIED"
      )
      assert.equal((await readCustomerSubscriptions(db, accountId)).length, 2)
      const before = await readCustomerSubscriptionDetails(
        db,
        accountId,
        "en",
        month2
      )
      assert.equal(
        before.find(({ membership }) => membership._id === pending._id).content,
        null
      )

      await applySubscriptionObservation(db, {
        id: pending._id,
        reference: "sub_other",
        gateway: "stripe",
        state: "active",
        at: month2,
        paid: { price, from: month2, until: month3, reference: "in_other" },
      })
      assert.equal(
        await readPendingSubscriptionCheckout(db, accountId, pending._id),
        null
      )
      assert.deepEqual(
        new Set(
          (
            await readCustomerSubscriptionDetails(db, accountId, "en", month2)
          ).map(({ content }) => content)
        ),
        new Set(["Legacy content", "Private " + pending.name])
      )
      assert.deepEqual(
        await readCustomerSubscriptionDetails(db, "visitor", "en", month2),
        []
      )

      await save("monthly", 4, "Original", false, "monthly")
      await save("monthly", 5, "Draft now published", true, draft)
      assert.equal(await migrateSubscriptionServices(db), 0)
      const catalog = await listPublishedSubscriptionServices(db, "en")
      assert.equal(catalog.length, 2)
      assert.equal(
        catalog.find((service) => service._id === "monthly").plans.length,
        3
      )
      assert.equal(
        catalog.some((service) =>
          service.plans.some((plan) => plan.id === "monthly")
        ),
        false
      )
      assert.equal(JSON.stringify(catalog).includes("Private"), false)
      const migrated = (await listSubscriptionServices(db)).find(
        (service) => service._id === "monthly"
      )
      assert.equal(
        migrated.plans.find(({ id }) => id === "monthly").published,
        false
      )
      const after = await readCustomerSubscriptionDetails(
        db,
        accountId,
        "en",
        month2
      )
      assert.equal(
        after.find(({ membership }) => membership._id === legacyId).content,
        "Private Original"
      )
    } finally {
      await db.dropDatabase()
      await client.close()
    }
  }
)

test(
  "scheduled Stripe subscription reconciliation recovers an interrupted first payment and due renewal without duplicate cycles",
  live,
  async () => {
    assert.ok(
      ["localhost", "127.0.0.1", "[::1]"].includes(new URL(uri).hostname)
    )
    const client = new MongoClient(uri)
    const db = client.db(
      "subscription_batch_test_" + randomUUID().replaceAll("-", "")
    )
    try {
      await initializeSubscriptions(db)
      const serviceId = await saveSubscriptionService(db, {
        id: null,
        revision: 0,
        names: { en: "Service" },
      })
      const planId = await saveSubscriptionPlan(
        db,
        { serviceId, planId: null, revision: 1 },
        {
          price,
          published: true,
          translations: {
            en: { name: "Plan", description: "", content: "Member content" },
          },
        }
      )
      const row = await beginSubscription(db, {
        accountId: "customer",
        email: "test@example.test",
        locale: "en",
        revision: 1,
        gateway: "stripe",
        serviceId,
        planId,
      })
      const reference = "cs_test_reconcile"
      await saveSubscriptionCheckout(db, row._id, "stripe", {
        reference,
        url: "https://checkout.stripe.com/c/pay/cs_test_reconcile",
      })
      const day = 86_400_000
      const now = Date.now()
      const previous = new Date(now - day)
      const future = new Date(now + day)
      function observation(invoice, from, until) {
        return {
          id: row._id,
          gateway: "stripe",
          reference: "sub_reconcile",
          state: "active",
          at: new Date(),
          nextPaymentAt: until,
          paid: { reference: invoice, from, until, price },
        }
      }
      let offline = true
      let renewalCount = 0
      const readers = {
        async subscriptionCheckout(input) {
          assert.equal(input.reference, reference)
          if (offline) throw new DOMException("Disconnected", "AbortError")
          return observation("in_first", new Date(now - 2 * day), previous)
        },
        async subscriptionRenewal(input) {
          assert.equal(input.reference, "sub_reconcile")
          renewalCount++
          return observation("in_renewed", previous, future)
        },
      }
      const run = () =>
        reconcileSandboxStripeSubscriptions(db, readers, {
          limit: 10,
          since: previous,
          signal: AbortSignal.timeout(5000),
        })
      assert.deepEqual(await run(), { selected: 1, checked: 0, failed: 1 })
      offline = false
      assert.deepEqual(await run(), { selected: 1, checked: 1, failed: 0 })
      assert.deepEqual(await run(), { selected: 1, checked: 1, failed: 0 })
      assert.deepEqual(await run(), { selected: 0, checked: 0, failed: 0 })
      assert.equal(renewalCount, 1)
      assert.equal(
        await db
          .collection("subscriptionPayments")
          .countDocuments({ subscriptionId: row._id }),
        2
      )
      const current = await readSubscriptionReturn(db, "customer", row._id)
      assert.deepEqual(current.paidUntil, future)
    } finally {
      await db.dropDatabase()
      await client.close()
    }
  }
)
