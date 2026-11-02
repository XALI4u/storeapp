import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import test from "node:test"
import { MongoClient, ObjectId } from "mongodb"
import {
  changeAdminAccess,
  readDevelopmentConfig,
  parseCommand,
} from "../scripts/admin-access.mjs"
import { ACCESS_GRANTS_COLLECTION, ADMIN_ACCESS } from "../src/access.ts"
import { resetDevelopmentDatabase } from "../scripts/reset-development.mjs"
import { getDatabase } from "@workspace/database/server"
import { createSetupService } from "../src/setup/service.ts"
import { readSetupPolicy } from "../src/setup/policy.ts"

const env = {
  NODE_ENV: "development",
  MONGODB_URI: "mongodb://localhost:27017/",
  MONGODB_DATABASE: "storeapp",
  ADMIN_URL: "http://localhost:3001",
  AUTH_SECRET: "isolated-policy-fixture-secret-32-characters",
  AUTH_SESSION_EXPIRES_IN_SECONDS: "86400",
  AUTH_SESSION_UPDATE_AGE_SECONDS: "3600",
  AUTH_PASSWORD_MIN_LENGTH: "12",
  AUTH_PASSWORD_MAX_LENGTH: "128",
  AUTH_RATE_LIMIT_WINDOW_SECONDS: "60",
  AUTH_RATE_LIMIT_MAX_REQUESTS: "60",
  AUTH_SIGN_IN_WINDOW_SECONDS: "60",
  AUTH_SIGN_IN_MAX_REQUESTS: "5",
  SETUP_TOKEN_TTL_SECONDS: "300",
  SETUP_SESSION_TTL_SECONDS: "120",
  SETUP_RATE_LIMIT_WINDOW_SECONDS: "60",
  SETUP_RATE_LIMIT_MAX_REQUESTS: "20",
}

test("development commands reject production and remote connections", () => {
  assert.equal(readDevelopmentConfig(env).database.name, "storeapp")
  for (const change of [
    { NODE_ENV: "production" },
    { MONGODB_URI: "mongodb://remote.example.test/" },
    { ADMIN_URL: "https://remote.example.test" },
  ])
    assert.throws(() => readDevelopmentConfig({ ...env, ...change }))
})

test("only omitted email selects all accounts; malformed arguments fail closed", () => {
  assert.deepEqual(parseCommand(["revoke"]), {
    action: "revoke",
    email: undefined,
  })
  assert.deepEqual(parseCommand(["grant", "--email", " Owner@Example.test "]), {
    action: "grant",
    email: "owner@example.test",
  })
  assert.equal(parseCommand(["setup"]).action, "setup")
  assert.equal(parseCommand(["reset"]).action, "reset")
  for (const args of [
    ["revoke", "--email"],
    ["revoke", "--email", ""],
    ["revoke", "--email", " "],
    ["revoke", "--emali", "owner@example.test"],
    ["setup", "--email", "x"],
    ["user"],
    ["reset", "--email", "owner@example.test"],
    [],
  ])
    assert.throws(() => parseCommand(args))
})

test(
  "real access commands target email or all accounts without creating identities or changing bans",
  {
    skip: !process.env.MONGODB_TEST_URI && "MONGODB_TEST_URI is not configured",
  },
  async () => {
    const client = new MongoClient(process.env.MONGODB_TEST_URI)
    const name = `storeapp_access_test_${randomUUID().replaceAll("-", "")}`
    const db = client.db(name)
    try {
      const grants = db.collection(ACCESS_GRANTS_COLLECTION)
      const fixture = new ObjectId(),
        owner = new ObjectId(),
        ordinary = new ObjectId()
      await db.collection("user").insertMany([
        { _id: fixture, email: "fixture@example.test" },
        { _id: owner, email: "owner@example.test" },
        { _id: ordinary, email: "ordinary@example.test" },
      ])
      await grants.createIndex({ userId: 1 }, { unique: true })
      await grants.insertMany([
        {
          userId: fixture.toString(),
          disabled: true,
          capabilities: ["fixture:other", ADMIN_ACCESS],
        },
        {
          userId: owner.toString(),
          disabled: false,
          capabilities: [ADMIN_ACCESS],
        },
      ])
      await changeAdminAccess(db, "revoke", "FIXTURE@example.test")
      assert.deepEqual(
        (await grants.findOne({ userId: fixture.toString() })).capabilities,
        ["fixture:other"]
      )
      assert.deepEqual(
        (await grants.findOne({ userId: owner.toString() })).capabilities,
        [ADMIN_ACCESS]
      )
      const before = await grants.find().toArray()
      await assert.rejects(
        changeAdminAccess(db, "grant", "absent@example.test")
      )
      await assert.rejects(changeAdminAccess(db, "revoke", ""))
      assert.deepEqual(await grants.find().toArray(), before)
      await changeAdminAccess(db, "grant")
      await changeAdminAccess(db, "grant")
      assert.equal(
        await grants.countDocuments({ capabilities: ADMIN_ACCESS }),
        3
      )
      assert.equal(
        (await grants.findOne({ userId: fixture.toString() })).disabled,
        true
      )
      await changeAdminAccess(db, "revoke")
      assert.equal(
        await grants.countDocuments({ capabilities: ADMIN_ACCESS }),
        0
      )
      assert.deepEqual(
        (await grants.findOne({ userId: fixture.toString() })).capabilities,
        ["fixture:other"]
      )
      assert.equal(await db.collection("user").countDocuments(), 3)
      const cli = (args) =>
        execFileSync(
          process.execPath,
          [
            "--conditions=react-server",
            fileURLToPath(
              new URL("../scripts/development-cli.mjs", import.meta.url)
            ),
            ...args,
          ],
          {
            env: {
              ...process.env,
              ...env,
              MONGODB_URI: process.env.MONGODB_TEST_URI,
              MONGODB_DATABASE: name,
            },
            stdio: "pipe",
            windowsHide: true,
          }
        )
      cli(["grant", "--email", "ordinary@example.test"])
      assert.equal(
        await grants.countDocuments({ capabilities: ADMIN_ACCESS }),
        1
      )
      cli(["grant"])
      assert.equal(
        await grants.countDocuments({ capabilities: ADMIN_ACCESS }),
        3
      )
      cli(["revoke"])
      assert.equal(
        await grants.countDocuments({ capabilities: ADMIN_ACCESS }),
        0
      )
      assert.throws(() => cli(["revoke", "--email", ""]))
      assert.equal(await db.collection("user").countDocuments(), 3)
    } finally {
      assert.match(name, /^storeapp_access_test_[a-f0-9]+$/)
      await db.dropDatabase()
      await client.close()
    }
  }
)

test("reset rejects production, remote and system databases before deletion", async () => {
  for (const change of [
    { NODE_ENV: "production" },
    { MONGODB_URI: "mongodb://remote.example.test/" },
    ...["admin", "local", "config"].map((MONGODB_DATABASE) => ({
      MONGODB_DATABASE,
    })),
  ])
    await assert.rejects(resetDevelopmentDatabase({ ...env, ...change }))
})

test(
  "real reset removes all selected database data, invalidates old setup and issues only a new token",
  {
    skip: !process.env.MONGODB_TEST_URI && "MONGODB_TEST_URI is not configured",
  },
  async () => {
    const name = `storeapp_reset_test_${randomUUID().replaceAll("-", "")}`
    const otherName = `storeapp_reset_other_${randomUUID().replaceAll("-", "")}`
    const resetEnv = {
      ...env,
      MONGODB_URI: process.env.MONGODB_TEST_URI,
      MONGODB_DATABASE: name,
    }
    const config = readDevelopmentConfig(resetEnv)
    const { db, client } = getDatabase(config.database)
    const other = client.db(otherName)
    try {
      await db.collection("user").insertOne({ email: "old@example.test" })
      await db.collection("session").insertOne({ token: "old-fixture-session" })
      await db.collection("products").insertOne({ fixture: true })
      await other.collection("marker").insertOne({ keep: true })
      const raw = await resetDevelopmentDatabase(resetEnv)
      assert.match(raw, /^[A-Za-z0-9_-]{43}$/)
      for (const collection of ["user", "session", "products"])
        assert.equal(await db.collection(collection).countDocuments(), 0)
      assert.equal(await other.collection("marker").countDocuments(), 1)
      const setup = createSetupService(config, readSetupPolicy(resetEnv), {
        supportedLocales: [],
      })
      const { session } = await setup.exchange(raw, "fixture")
      assert.equal(await setup.status(session), "ready")
      await db
        .collection("storeInstallation")
        .updateOne({ key: "store" }, { $set: { status: "complete" } })
      const replacement = await resetDevelopmentDatabase(resetEnv)
      await assert.rejects(setup.exchange(raw, "fixture"))
      assert.equal(await setup.status(session), "token-required")
      const replacementAuthorization = await setup.exchange(
        replacement,
        "fixture"
      )
      const indexes = await db.collection("user").indexes()
      assert.ok(indexes.some((index) => index.unique && index.key.email === 1))
      assert.equal(await db.collection("user").countDocuments(), 0)
      await assert.rejects(
        resetDevelopmentDatabase({ ...resetEnv, SETUP_TOKEN_TTL_SECONDS: "" })
      )
      assert.equal(
        await setup.status(replacementAuthorization.session),
        "ready"
      )
    } finally {
      assert.match(name, /^storeapp_reset_test_[a-f0-9]+$/)
      assert.match(otherName, /^storeapp_reset_other_[a-f0-9]+$/)
      await db.dropDatabase()
      await other.dropDatabase()
      await client.close()
    }
  }
)
