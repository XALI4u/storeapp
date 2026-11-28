import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { MongoClient } from "mongodb"
import { moyasarCheckoutMethods } from "../src/moyasar-methods.ts"
import {
  readPaymentSettings,
  savePaymentSettings,
  validatePaymentSettings,
} from "../src/settings.ts"

const selected = {
  primary: "moyasar",
  methods: ["cards", "stcPay"],
  addons: ["tabby", "tamara"],
}
const noWallets = { stcPay: false, applePay: null }

test("gateway settings enforce one primary and accept both installment add-ons", () => {
  const settings = validatePaymentSettings(selected)
  assert.deepEqual(settings, {
    primary: { gateway: "moyasar", methods: ["cards", "stcPay"] },
    addons: ["tabby", "tamara"],
  })
  assert.deepEqual(moyasarCheckoutMethods(null, "SAR", noWallets).methods, [
    "creditcard",
  ])
  assert.deepEqual(moyasarCheckoutMethods(settings, "SAR", noWallets).methods, [
    "creditcard",
  ])
  assert.deepEqual(
    moyasarCheckoutMethods(
      validatePaymentSettings({ primary: null, methods: [], addons: [] }),
      "SAR",
      noWallets
    ).methods,
    []
  )
  assert.throws(
    () => validatePaymentSettings({ ...selected, primary: null, methods: [] }),
    { code: "primaryRequired" }
  )
  assert.throws(
    () =>
      validatePaymentSettings({ ...selected, primary: ["moyasar", "stripe"] }),
    { code: "invalid" }
  )
  assert.throws(
    () => validatePaymentSettings({ ...selected, addons: ["stripe"] }),
    { code: "invalid" }
  )
  assert.throws(
    () => validatePaymentSettings({ ...selected, primary: "stripe" }),
    { code: "invalid" }
  )
  assert.throws(() => validatePaymentSettings({ ...selected, methods: [] }), {
    code: "methodRequired",
  })
})

test("Moyasar wallets require merchant opt-in, account support and the checkout currency", () => {
  const applePay = {
    origin: "https://shop.example.com",
    country: "SA",
    label: "Test Store",
  }
  const configured = { stcPay: true, applePay }
  const settings = validatePaymentSettings({
    ...selected,
    methods: ["stcPay", "applePay"],
  })
  assert.deepEqual(moyasarCheckoutMethods(settings, "EUR", configured), {
    methods: [],
    applePay: null,
  })
  assert.deepEqual(
    moyasarCheckoutMethods(settings, "SAR", noWallets).methods,
    []
  )
  assert.deepEqual(
    moyasarCheckoutMethods(validatePaymentSettings(selected), "SAR", configured)
      .methods,
    ["creditcard", "stcpay"]
  )
  assert.deepEqual(moyasarCheckoutMethods(settings, "SAR", configured), {
    methods: ["stcpay", "applepay"],
    applePay: {
      ...applePay,
      validateMerchantUrl: "https://api.moyasar.com/v1/applepay/initiate",
    },
  })
})

const uri = process.env.MONGODB_TEST_URI
test(
  "a concurrent save cannot select two gateways or overwrite the first selection",
  { skip: !uri },
  async () => {
    assert.match(uri, /^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/?$/)
    const client = new MongoClient(uri)
    const db = client.db("payments_test_" + randomUUID().replaceAll("-", ""))
    try {
      assert.deepEqual(await readPaymentSettings(db), {
        revision: 0,
        settings: null,
      })
      const stripe = {
        primary: "stripe",
        methods: ["cards"],
        addons: ["tabby", "tamara"],
      }
      const writes = await Promise.allSettled([
        savePaymentSettings(db, 0, selected),
        savePaymentSettings(db, 0, stripe),
      ])
      assert.equal(
        writes.filter(({ status }) => status === "fulfilled").length,
        1
      )
      assert.equal(
        writes.find(({ status }) => status === "rejected").reason.code,
        "conflict"
      )
      assert.equal(await db.collection("paymentSettings").countDocuments(), 1)
      const updated = await savePaymentSettings(db, 1, stripe)
      assert.equal(updated.settings.primary.gateway, "stripe")
      assert.equal(updated.revision, 2)
      assert.deepEqual(
        moyasarCheckoutMethods(updated.settings, "SAR", noWallets).methods,
        []
      )
      await assert.rejects(savePaymentSettings(db, 1, selected), {
        code: "conflict",
      })
    } finally {
      try {
        await db.dropDatabase()
      } finally {
        await client.close()
      }
    }
  }
)
