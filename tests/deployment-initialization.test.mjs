import assert from "node:assert/strict"
import test from "node:test"
import { randomUUID } from "node:crypto"
import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { createRequire } from "node:module"
import { setTimeout as delay } from "node:timers/promises"
import { initializeDeployment } from "../scripts/initialize-deployment.mjs"
import {
  initializeDatabase,
  INITIALIZATION_COLLECTION,
  readInitializationPolicy,
} from "../packages/database/src/initialization.ts"

const { MongoClient, ObjectId } = createRequire(
  new URL("../packages/database/package.json", import.meta.url)
)("mongodb")
const uri = process.env.MONGODB_TEST_URI ?? "mongodb://localhost:27017/"
assert.match(
  uri,
  /^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/?$/,
  "Initialization tests require a local database"
)
const execute = promisify(execFile)
async function fixture(run) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 })
  const db = client.db(
    `storeapp_initialization_${randomUUID().replaceAll("-", "")}`
  )
  const env = {
    VERCEL: "1",
    VERCEL_ENV: "production",
    ADMIN_URL: "https://admin.example.test",
    MONGODB_URI: uri,
    MONGODB_DATABASE: db.databaseName,
    AUTH_SECRET: randomUUID() + randomUUID(),
    AUTH_SESSION_EXPIRES_IN_SECONDS: "86400",
    AUTH_SESSION_UPDATE_AGE_SECONDS: "3600",
    AUTH_PASSWORD_MIN_LENGTH: "12",
    AUTH_PASSWORD_MAX_LENGTH: "128",
    AUTH_RATE_LIMIT_WINDOW_SECONDS: "60",
    AUTH_RATE_LIMIT_MAX_REQUESTS: "60",
    AUTH_SIGN_IN_WINDOW_SECONDS: "60",
    AUTH_SIGN_IN_MAX_REQUESTS: "5",
    AUTH_API_KEY_EXPIRES_IN_SECONDS: "604800",
    AUTH_API_KEY_RATE_WINDOW_MS: "60000",
    AUTH_API_KEY_RATE_MAX: "30",
  }
  try {
    await client.connect()
    await run(db, env)
  } finally {
    await db.dropDatabase()
    await client.close()
  }
}

test("local, preview and other platforms skip initialization before reading credentials", async () => {
  for (const env of [
    {},
    { VERCEL: "1", VERCEL_ENV: "preview" },
    { VERCEL: "0", VERCEL_ENV: "production" },
  ])
    assert.equal(await initializeDeployment(env), false)
  for (const value of ["", "0", "-1", "NaN", "2147483648"])
    assert.throws(
      () =>
        readInitializationPolicy({ DATABASE_INITIALIZATION_LEASE_MS: value }),
      /INVALID_INITIALIZATION_POLICY/
    )
})

test("two deployment processes initialize the same database and preserve merchant data on repetition", () =>
  fixture(async (db, env) => {
    const deploy = () =>
      execute(
        process.execPath,
        ["--conditions=react-server", "scripts/initialize-deployment.mjs"],
        { env: { ...process.env, ...env }, timeout: 60000 }
      )
    const results = await Promise.all([deploy(), deploy()])
    for (const result of results)
      assert.match(result.stdout, /initialization completed/)
    assert.equal(await db.collection("user").countDocuments(), 0)
    assert.equal(await db.collection("accessGrants").countDocuments(), 0)
    assert.equal(await db.collection("storeInstallation").countDocuments(), 0)
    assert.equal(await db.collection("categoryState").countDocuments(), 1)
    assert.ok(
      (await db.collection("categories").listIndexes().toArray()).some(
        (index) => index.name === "category_slug_ar" && index.unique
      )
    )
    const lock = await db
      .collection(INITIALIZATION_COLLECTION)
      .findOne({ _id: "deployment" })
    assert.equal(lock.owner, null)
    assert.ok(lock.lastCompletedAt instanceof Date)

    const id = new ObjectId()
    const user = {
      _id: id,
      email: "merchant@example.test",
      name: "Existing merchant",
    }
    const grant = {
      userId: id.toString(),
      disabled: false,
      capabilities: ["admin:access"],
    }
    const installation = {
      key: "store",
      status: "complete",
      ownerId: id.toString(),
      storeName: "Existing store",
      generation: 7,
    }
    const presentation = {
      _id: "store",
      activeTheme: "merchant-theme",
      settings: { custom: { accent: "#123456" } },
      revision: 9,
      revalidationPending: false,
    }
    await db.collection("user").insertOne(user)
    await db.collection("accessGrants").insertOne(grant)
    await db.collection("storeInstallation").insertOne(installation)
    await db.collection("storePresentation").insertOne(presentation)
    const before = await db
      .collection("storeInstallation")
      .findOne({ key: "store" })
    await deploy()
    assert.deepEqual(await db.collection("user").findOne({ _id: id }), user)
    assert.deepEqual(
      await db.collection("accessGrants").findOne({ userId: id.toString() }),
      grant
    )
    assert.deepEqual(
      await db.collection("storeInstallation").findOne({ key: "store" }),
      before
    )
    assert.deepEqual(
      await db.collection("storePresentation").findOne({ _id: "store" }),
      presentation
    )
  }))

test("online initialization preserves legacy indexes and fills only missing presentation state", () =>
  fixture(async (db, env) => {
    await db
      .collection("user")
      .createIndex({ username: 1 }, { name: "legacy_username", unique: true })
    await db.collection("storeInstallation").insertOne({
      key: "store",
      status: "complete",
      storeName: "Existing store",
    })
    await initializeDeployment(env)
    const indexes = await db.collection("user").listIndexes().toArray()
    assert.ok(
      indexes.some((index) => index.name === "legacy_username" && index.unique)
    )
    assert.ok(
      indexes.some(
        (index) =>
          index.name === "identity_username_unique" &&
          index.partialFilterExpression
      )
    )
    const presentation = await db
      .collection("storePresentation")
      .findOne({ _id: "store" })
    assert.ok(presentation?.activeTheme)
    assert.equal(presentation.revision, 0)
    await initializeDeployment(env)
    assert.deepEqual(
      await db.collection("storePresentation").findOne({ _id: "store" }),
      presentation
    )
    assert.equal(await db.collection("user").countDocuments(), 0)
  }))

test("failed unique index construction stops initialization and a repaired retry completes", () =>
  fixture(async (db, env) => {
    await db
      .collection("categories")
      .insertMany([
        { translations: { ar: { slug: "duplicate" } } },
        { translations: { ar: { slug: "duplicate" } } },
      ])
    await assert.rejects(
      initializeDeployment(env),
      /INITIALIZATION_STEP_FAILED:category-indexes/
    )
    const lock = await db
      .collection(INITIALIZATION_COLLECTION)
      .findOne({ _id: "deployment" })
    assert.equal(lock.owner, null)
    assert.equal(lock.lastCompletedAt, undefined)
    assert.equal(await db.collection("categories").countDocuments(), 2)
    await db.collection("categories").deleteOne({})
    assert.equal(await initializeDeployment(env), true)
  }))

test("a heartbeat keeps concurrent initializers serialized beyond one lease", () =>
  fixture(async (db) => {
    const policy = { leaseMs: 1200, waitMs: 8000 }
    let active = 0,
      maximum = 0,
      started
    const ready = new Promise((resolve) => {
      started = resolve
    })
    const first = initializeDatabase(
      db,
      [
        {
          id: "slow-additive-step",
          async run() {
            active++
            maximum = Math.max(maximum, active)
            started()
            await delay(1800)
            active--
          },
        },
      ],
      policy
    )
    await ready
    const second = initializeDatabase(
      db,
      [
        {
          id: "other-deployment",
          async run() {
            active++
            maximum = Math.max(maximum, active)
            active--
          },
        },
      ],
      policy
    )
    await Promise.all([first, second])
    assert.equal(maximum, 1)
  }))

test("abandoned leases recover and an obsolete owner cannot complete or unlock a successor", () =>
  fixture(async (db) => {
    const locks = db.collection(INITIALIZATION_COLLECTION)
    await locks.insertOne({
      _id: "deployment",
      owner: "abandoned",
      expiresAt: new Date(0),
    })
    let recovered = false
    await initializeDatabase(
      db,
      [
        {
          id: "recover",
          async run() {
            recovered = true
          },
        },
      ],
      { leaseMs: 2000, waitMs: 1000 }
    )
    assert.ok(recovered)
    await locks.updateOne(
      { _id: "deployment" },
      { $unset: { lastCompletedAt: "" } }
    )
    let nextRan = false
    await assert.rejects(
      initializeDatabase(
        db,
        [
          {
            id: "paused-owner",
            async run() {
              await locks.updateOne(
                { _id: "deployment" },
                {
                  $set: {
                    owner: "successor",
                    expiresAt: new Date(Date.now() + 60000),
                  },
                }
              )
            },
          },
          {
            id: "must-not-run",
            async run() {
              nextRan = true
            },
          },
        ],
        { leaseMs: 2000, waitMs: 1000 }
      ),
      /INITIALIZATION_LEASE_LOST/
    )
    const lock = await locks.findOne({ _id: "deployment" })
    assert.equal(lock.owner, "successor")
    assert.equal(lock.lastCompletedAt, undefined)
    assert.equal(nextRan, false)
    await assert.rejects(
      initializeDatabase(
        db,
        [
          {
            id: "blocked",
            async run() {
              assert.fail("Busy lock must not run work")
            },
          },
        ],
        { leaseMs: 300, waitMs: 30 }
      ),
      /INITIALIZATION_LOCK_TIMEOUT/
    )
  }))
