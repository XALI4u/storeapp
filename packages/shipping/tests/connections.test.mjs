import assert from "node:assert/strict"
import { createCipheriv, randomBytes, randomUUID } from "node:crypto"
import test from "node:test"
import { MongoClient } from "mongodb"
import { credentialVault } from "@workspace/database/credential-vault"
import {
  providerConnectionStatus,
  readProviderConnection,
  saveOtoConnection,
} from "../src/connections.ts"

const uri = process.env.MONGODB_TEST_URI
test(
  "OTO keeps its stored credentials, verifies rotation and isolates shipping keys",
  { skip: !uri },
  async () => {
    assert.match(uri, /^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/?$/)
    const client = new MongoClient(uri)
    const db = client.db(
      "shipping_connection_test_" + randomUUID().replaceAll("-", "")
    )
    const key = randomBytes(32)
    const keys = JSON.stringify({ first: key.toString("base64url") })
    const env = {
      SHIPPING_VAULT_KEYS: keys,
      SHIPPING_VAULT_ACTIVE_KEY: "first",
      PAYMENT_VAULT_KEYS: keys,
      PAYMENT_VAULT_ACTIVE_KEY: "first",
    }
    const vault = credentialVault(env, "shipping")
    const legacy = {
      refreshToken: "previous",
      webhookSecretKey: "",
      webhookAuthorizationKey: "",
    }
    const options = {}
    try {
      // Encode the previous writer's wire format independently of the current vault.
      const iv = randomBytes(12)
      const cipher = createCipheriv("aes-256-gcm", key, iv)
      cipher.setAAD(
        Buffer.from(
          JSON.stringify([
            "storeapp.shipping-credentials",
            1,
            db.databaseName,
            "oto",
            "test",
            "oto",
            1,
            "[]",
          ])
        )
      )
      const body = Buffer.concat([
        cipher.update(JSON.stringify(legacy), "utf8"),
        cipher.final(),
      ])
      const sealed = {
        version: 1,
        keyId: "first",
        iv: iv.toString("base64url"),
        ciphertext: body.toString("base64url"),
        tag: cipher.getAuthTag().toString("base64url"),
      }
      await db
        .collection("sandboxProviderConnections")
        .insertOne({ _id: "oto", revision: 1, options, sealed })
      assert.deepEqual(await readProviderConnection(db, vault, "oto"), {
        revision: 1,
        ...legacy,
      })
      await assert.rejects(
        readProviderConnection(db, credentialVault(env, "payment"), "oto")
      )
      const verify = async (_url, request) => {
        assert.equal(JSON.parse(request.body).refresh_token, "replacement")
        return Response.json({
          success: true,
          access_token: "access",
          expires_in: "3600",
        })
      }
      const save = (input, fetcher) =>
        saveOtoConnection(db, vault, 1, input, "merchant", 1000, fetcher)
      await assert.rejects(save({ webhookSecretKey: "only-one" }, verify), {
        code: "invalid",
      })
      await assert.rejects(
        save(
          { refreshToken: "replacement" },
          async () => new Response(null, { status: 401 })
        ),
        { code: "verificationFailed" }
      )
      assert.equal(
        (await readProviderConnection(db, vault, "oto")).refreshToken,
        "previous"
      )
      await save({ refreshToken: "replacement" }, verify)
      await assert.rejects(save({ refreshToken: "replacement" }, verify), {
        code: "conflict",
      })
      assert.deepEqual(await providerConnectionStatus(db, "oto"), {
        revision: 2,
        options,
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
