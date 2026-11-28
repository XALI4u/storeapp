import assert from "node:assert/strict"
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto"
import test from "node:test"
import { MongoClient } from "mongodb"
import { credentialVault } from "@workspace/database/credential-vault"
import {
  authorizePaymentAdmin,
  authorizePaymentJobs,
  initializePaymentAdmin,
  requestPaymentAdmin,
  requestStripeReconciliation,
} from "../src/payment-admin.ts"
import {
  readStripeConnection,
  saveStripeConnection,
  stripeOperations,
} from "../src/stripe-connection.ts"

const key = () => randomBytes(32).toString("base64url")
function vault(keys, active) {
  return credentialVault({
    PAYMENT_VAULT_KEYS: JSON.stringify(keys),
    PAYMENT_VAULT_ACTIVE_KEY: active,
  }, "payment")
}
const uri = process.env.MONGODB_TEST_URI
const live = { skip: !uri && "MONGODB_TEST_URI required" }

test("the vault binds secrets to a connection and accepts a previous key during rotation", () => {
  const keys = { first: key(), second: key() }
  const first = vault(keys, "first")
  const second = vault(keys, "second")
  const context = {
    database: "fixture",
    gateway: "stripe",
    environment: "test",
    accountId: "acct_1",
    revision: 1,
    options: "SAR",
  }
  const secrets = { key: "private fixture" }
  const sealed = first.seal(context, secrets)
  assert.notDeepEqual(sealed, first.seal(context, secrets))
  assert.deepEqual(second.open(context, sealed), secrets)
  assert.throws(() => second.open({ ...context, revision: 2 }, sealed))
  assert.throws(() =>
    second.open(context, {
      ...sealed,
      tag: Buffer.alloc(16).toString("base64url"),
    })
  )
  assert.equal(second.seal(context, secrets).keyId, "second")
})

test(
  "Admin requests are signed and single-use; Stripe credentials stay out of settings and audits",
  live,
  async () => {
    assert.ok(
      ["localhost", "127.0.0.1", "[::1]"].includes(new URL(uri).hostname)
    )
    const client = new MongoClient(uri)
    const db = client.db(
      "payment_vault_test_" + randomUUID().replaceAll("-", "")
    )
    const credentialVault = vault({ first: key() }, "first")
    const keys = generateKeyPairSync("ed25519")
    const env = {
      NODE_ENV: "development",
      STOREFRONT_URL: "http://localhost:3000",
      PAYMENT_ADMIN_PRIVATE_KEY: keys.privateKey
        .export({ format: "der", type: "pkcs8" })
        .toString("base64url"),
      PAYMENT_ADMIN_PUBLIC_KEY: keys.publicKey
        .export({ format: "der", type: "spki" })
        .toString("base64url"),
    }
    const command = {
      operation: "configure-stripe",
      actor: "merchant",
      revision: 0,
      secretKey: "rk_test_fixture",
      webhookSecret: "whsec_fixture",
      currencies: "SAR, USD",
      apiVersion: "",
    }
    let account = "acct_fixture"
    const stripe = async (url, init) => {
      assert.equal(url, "https://api.stripe.com/v1/account")
      assert.ok(init.headers.authorization.startsWith("Bearer rk_test_"))
      return Response.json({ object: "account", id: account })
    }
    try {
      await initializePaymentAdmin(db)
      const result = await requestPaymentAdmin(
        env,
        command,
        async (url, init) => {
          assert.equal(url.pathname, "/api/payments/internal/admin")
          const signedRequest = new Request(url, init)
          const intercepted = new Request(url, {
            ...init,
            body: JSON.stringify({ ...command, currencies: "USD" }),
          })
          assert.equal(await authorizePaymentAdmin(db, intercepted, env), null)
          const verified = await authorizePaymentAdmin(
            db,
            signedRequest.clone(),
            env
          )
          assert.deepEqual(verified, command)
          assert.equal(
            await authorizePaymentAdmin(db, signedRequest, env),
            null
          )
          await saveStripeConnection(
            db,
            credentialVault,
            verified,
            verified.actor,
            stripe
          )
          return Response.json("saved")
        }
      )
      assert.equal(result, "saved")
      const jobKeys = generateKeyPairSync("ed25519")
      const jobsEnv = {
        ...env,
        COMMERCE_JOBS_ENVIRONMENT: "sandbox",
        PAYMENT_JOBS_PRIVATE_KEY: jobKeys.privateKey
          .export({ format: "der", type: "pkcs8" })
          .toString("base64url"),
        PAYMENT_JOBS_PUBLIC_KEY: jobKeys.publicKey
          .export({ format: "der", type: "spki" })
          .toString("base64url"),
      }
      const batch = {
        database: db.databaseName,
        limit: 10,
        lookbackMinutes: 60,
        timeoutMs: 1000,
      }
      const verifyJob = async (url, init) => {
        assert.equal(url.pathname, "/api/payments/internal/reconcile")
        const request = new Request(url, init)
        assert.equal(
          await authorizePaymentAdmin(db, request.clone(), jobsEnv),
          null
        )
        const forged = new Request(url, {
          ...init,
          body: JSON.stringify({ ...batch, limit: 11 }),
        })
        assert.equal(await authorizePaymentJobs(db, forged, jobsEnv), null)
        assert.deepEqual(
          await authorizePaymentJobs(db, request.clone(), jobsEnv),
          batch
        )
        assert.equal(await authorizePaymentJobs(db, request, jobsEnv), null)
      }
      await assert.rejects(
        requestStripeReconciliation(
          jobsEnv,
          batch,
          AbortSignal.timeout(5000),
          async (url, init) => {
            await verifyJob(url, init)
            throw new DOMException(
              "The caller disconnected after acceptance",
              "AbortError"
            )
          }
        ),
        { name: "AbortError" }
      )
      assert.deepEqual(
        await requestStripeReconciliation(
          jobsEnv,
          batch,
          AbortSignal.timeout(5000),
          async (url, init) => {
            await verifyJob(url, init)
            return Response.json({ failed: 0 })
          }
        ),
        { failed: 0 }
      )
      const publicState = await readStripeConnection(db)
      assert.deepEqual(publicState.currencies, ["SAR", "USD"])
      assert.equal(publicState.sealed, undefined)
      const saved = await db.collection("paymentGatewayConnections").findOne()
      const audit = await db.collection("paymentConnectionAudit").findOne()
      for (const record of [saved, audit]) {
        const serialized = JSON.stringify(record)
        assert.ok(!serialized.includes(command.secretKey))
        assert.ok(!serialized.includes(command.webhookSecret))
      }
      assert.equal(audit.actor, "merchant")
      account = "acct_other"
      await assert.rejects(
        saveStripeConnection(
          db,
          credentialVault,
          { ...command, revision: 1 },
          "merchant",
          stripe
        ),
        { code: "accountMismatch" }
      )
      assert.equal((await readStripeConnection(db)).revision, 1)
      account = "acct_fixture"
      await saveStripeConnection(
        db,
        credentialVault,
        {
          ...command,
          revision: 1,
          secretKey: "",
          webhookSecret: "",
          currencies: "SAR",
        },
        "merchant",
        stripe
      )
      const operations = await stripeOperations(db, credentialVault)
      assert.equal(operations.supports("SAR"), true)
      assert.equal(operations.supports("USD"), false)
      assert.equal((await readStripeConnection(db)).revision, 2)
      assert.equal(
        await db.collection("paymentConnectionAudit").countDocuments(),
        2
      )
    } finally {
      await db.dropDatabase()
      await client.close()
    }
  }
)
