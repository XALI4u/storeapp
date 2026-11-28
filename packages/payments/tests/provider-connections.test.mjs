import assert from "node:assert/strict"
import { randomBytes, randomUUID } from "node:crypto"
import test from "node:test"
import { MongoClient } from "mongodb"
import { checkoutGateways } from "../src/checkout.ts"
import { savePaymentSettings } from "../src/settings.ts"
import { installmentCheckout } from "../src/installments.ts"
import { credentialVault } from "@workspace/database/credential-vault"
import {
  providerConnectionStatus,
  readProviderConnection,
  saveProviderConnection,
} from "../src/provider-connections.ts"

const uri = process.env.MONGODB_TEST_URI
const live = { skip: !uri && "MONGODB_TEST_URI required" }

async function fixture(run) {
  assert.match(uri, /^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/?$/)
  const client = new MongoClient(uri)
  const db = client.db("provider_test_" + randomUUID().replaceAll("-", ""))
  const keys = JSON.stringify({
    fixture: randomBytes(32).toString("base64url"),
  })
  const env = {
    PAYMENT_VAULT_KEYS: keys,
    PAYMENT_VAULT_ACTIVE_KEY: "fixture",
    SHIPPING_VAULT_KEYS: keys,
    SHIPPING_VAULT_ACTIVE_KEY: "fixture",
  }
  try {
    await client.connect()
    await run(
      db,
      credentialVault(env, "payment"),
      credentialVault(env, "shipping")
    )
  } finally {
    try {
      await db.dropDatabase()
    } finally {
      await client.close()
    }
  }
}

test(
  "verified provider rotation updates the next read without exposing tokens or losing the previous valid key",
  live,
  () =>
    fixture(async (db, payments, shipping) => {
      const initial = {
        secretKey: "sk_test_original",
        publishableKey: "pk_test_original",
        webhookSecret: "webhook-fixture-01234567890123456789",
        stcPay: "on",
      }
      const probe = async (url) => {
        assert.match(url, /^https:\/\/api\.moyasar\.com\/v1\/payments\?/)
        return new Response(null, { status: 200 })
      }
      assert.equal(await readProviderConnection(db, payments, "moyasar"), null)
      await saveProviderConnection(
        db,
        payments,
        "moyasar",
        0,
        initial,
        "actor",
        probe
      )
      await assert.rejects(
        saveProviderConnection(
          db,
          payments,
          "moyasar",
          1,
          { ...initial, secretKey: "sk_test_bad" },
          "actor",
          async () => new Response(null, { status: 401 })
        ),
        { code: "verificationFailed" }
      )
      assert.equal(
        (await readProviderConnection(db, payments, "moyasar")).secretKey,
        initial.secretKey
      )
      await saveProviderConnection(
        db,
        payments,
        "moyasar",
        1,
        {
          secretKey: "sk_test_new",
          publishableKey: "pk_test_new",
          stcPay: "on",
        },
        "actor",
        probe
      )
      const read = await readProviderConnection(db, payments, "moyasar")
      assert.equal(read.secretKey, "sk_test_new")
      assert.equal(read.webhookSecret, initial.webhookSecret)
      assert.equal(read.stcPay, "")
      const status = await providerConnectionStatus(db, "moyasar")
      assert.deepEqual(Object.keys(status).sort(), ["options", "revision"])
      const stored = await db
        .collection("sandboxProviderConnections")
        .findOne({ _id: "moyasar" })
      assert.ok(!JSON.stringify(stored).includes(initial.webhookSecret))
      await assert.rejects(readProviderConnection(db, shipping, "moyasar"))
      await assert.rejects(
        saveProviderConnection(
          db,
          payments,
          "moyasar",
          1,
          initial,
          "actor",
          probe
        ),
        { code: "conflict" }
      )
    })
)

test(
  "Tamara needs full Sandbox capture evidence after enabling or rotating the token",
  live,
  () =>
    fixture(async (db, vault) => {
      const fields = {
        apiToken: "fixture-token",
        notificationToken: "fixture-notice",
        market: "SA:SAR",
      }
      await saveProviderConnection(db, vault, "tamara", 0, fields, "actor")
      assert.equal(
        (await readProviderConnection(db, vault, "tamara")).autoCapture,
        ""
      )
      assert.equal(await installmentCheckout(db, vault, "tamara", "SA", "SAR"), null)
      const reference = randomUUID()
      const capture = async (url) => {
        assert.equal(url, "https://api-sandbox.tamara.co/orders/" + reference)
        return Response.json({
          order_id: reference,
          status: "fully_captured",
          total_amount: { amount: 100, currency: "SAR" },
          captured_amount: { amount: 100, currency: "SAR" },
          refunded_amount: { amount: 0, currency: "SAR" },
        })
      }
      await saveProviderConnection(
        db,
        vault,
        "tamara",
        1,
        {
          market: fields.market,
          autoCapture: "on",
          verificationReference: reference,
        },
        "actor",
        capture
      )
      assert.equal(
        (await readProviderConnection(db, vault, "tamara")).autoCapture,
        "on"
      )
      assert.equal(typeof await installmentCheckout(db, vault, "tamara", "SA", "SAR"), "function")
      assert.equal(await installmentCheckout(db, vault, "tamara", "AE", "SAR"), null)
      await savePaymentSettings(db, 0, { primary: "moyasar", methods: ["cards"], addons: ["tamara"] })
      const context = { country: "SA", currency: "SAR", installmentsAllowed: true }
      assert.deepEqual(Object.keys(await checkoutGateways(db, vault, context)), ["tamara"])
      assert.deepEqual(await checkoutGateways(db, vault, { ...context, installmentsAllowed: false }), {})
      await assert.rejects(
        saveProviderConnection(
          db,
          vault,
          "tamara",
          2,
          { ...fields, apiToken: "fixture-new", autoCapture: "on" },
          "actor"
        ),
        { code: "invalid" }
      )
      assert.equal(
        (await readProviderConnection(db, vault, "tamara")).apiToken,
        fields.apiToken
      )
    })
)

test(
  "Tabby checks the configured region and clears capture approval after credential rotation",
  live,
  () =>
    fixture(async (db, vault) => {
      const fields = {
        secretKey: "sk_test_tabby",
        webhookSecret: "tabby-webhook",
        region: "sa",
        merchantCode: "test-merchant",
        market: "SA:SAR",
        immediateCapture: "on",
      }
      const probe = async (url) => {
        assert.equal(url, "https://api.tabby.sa/api/v2/payments?limit=1")
        return new Response(null, { status: 200 })
      }
      await saveProviderConnection(
        db,
        vault,
        "tabby",
        0,
        fields,
        "actor",
        probe
      )
      assert.equal(
        (await readProviderConnection(db, vault, "tabby")).immediateCapture,
        "on"
      )
      await saveProviderConnection(
        db,
        vault,
        "tabby",
        1,
        { ...fields, secretKey: "sk_test_replaced" },
        "actor",
        probe
      )
      assert.equal(
        (await readProviderConnection(db, vault, "tabby")).immediateCapture,
        ""
      )
      assert.equal(await installmentCheckout(db, vault, "tabby", "SA", "SAR"), null)
    })
)
