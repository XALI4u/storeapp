import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test, { after } from "node:test"
import { createServer, connect } from "node:net"
import { once } from "node:events"
import { getDatabase } from "@workspace/database/server"
import { initializeAuthDatabase } from "../src/initialize.ts"
import { createSetupService } from "../src/setup/service.ts"
import {
  INSTALLATION_COLLECTION,
  INSTALLATION_KEY,
} from "../src/setup/schema.ts"
import { ACCESS_GRANTS_COLLECTION } from "../src/access.ts"

const policy = {
  tokenTtlSeconds: 300,
  sessionTtlSeconds: 120,
  rateWindowSeconds: 60,
  rateMax: 100,
}
const input = {
  name: "Fixture Owner",
  email: "owner@example.test",
  password: "isolated-fixture-password",
  storeName: "Fixture Store",
  defaultLocale: "ar",
  timeZone: "Asia/Riyadh",
}
const clients = new Set()
after(async () => {
  for (const client of clients) await client.close()
})

async function fixture(run) {
  const name = `storeapp_setup_test_${randomUUID().replaceAll("-", "")}`
  const config = {
    origin: "http://localhost:3001",
    secret: randomUUID() + randomUUID(),
    cookiePrefix: "setup-test-admin",
    database: {
      uri: process.env.MONGODB_TEST_URI,
      name,
      options: { serverSelectionTimeoutMS: 5000 },
    },
    session: { expiresIn: 86400, updateAge: 3600 },
    password: { minLength: 12, maxLength: 128 },
    rateLimit: {
      window: 60,
      max: 100,
      signInWindow: 60,
      signInMax: 5,
      trustedIpHeader: "x-test-ip",
    },
  }
  const { db, client } = getDatabase(config.database)
  clients.add(client)
  try {
    await initializeAuthDatabase(config)
    await run(config, db)
  } finally {
    assert.match(name, /^storeapp_setup_test_[a-f0-9]+$/)
    await db.dropDatabase()
  }
}
const live = {
  skip: !process.env.MONGODB_TEST_URI && "MONGODB_TEST_URI is not configured",
}

test(
  "setup remains authoritative when the URI requests secondary reads",
  live,
  async () => {
    await fixture(async (config, db) => {
      const uri = new URL(config.database.uri)
      uri.searchParams.set("readPreference", "secondaryPreferred")
      const authoritativeConfig = {
        ...config,
        database: { ...config.database, uri: uri.href },
      }
      const { client } = getDatabase(authoritativeConfig.database)
      assert.equal(client.readPreference.mode, "primary")
      clients.add(client)
      try {
        const setup = createSetupService(authoritativeConfig, policy, {
          supportedLocales: ["ar", "en"],
        })
        const { session } = await setup.exchange(
          await setup.issue(),
          "primary-fixture"
        )
        await setup.complete(session, input, "primary-fixture")
        assert.equal(
          (
            await db
              .collection(INSTALLATION_COLLECTION)
              .findOne({ key: INSTALLATION_KEY })
          ).status,
          "complete"
        )
      } finally {
        await client.close()
      }
    })
  }
)

test(
  "setup recovers on the same service after an initial MongoDB connection failure",
  live,
  async (t) => {
    const upstream = new URL(process.env.MONGODB_TEST_URI)
    if (!["localhost", "127.0.0.1"].includes(upstream.hostname)) {
      t.skip("TCP failure injection requires local MongoDB")
      return
    }
    let available = false
    const sockets = new Set()
    const gate = createServer((socket) => {
      sockets.add(socket)
      socket.on("close", () => sockets.delete(socket))
      if (!available) {
        socket.destroy()
        return
      }
      const target = connect(Number(upstream.port || 27017), upstream.hostname)
      sockets.add(target)
      target.on("close", () => sockets.delete(target))
      target.on("error", () => socket.destroy())
      socket.on("error", () => target.destroy())
      socket.pipe(target).pipe(socket)
    }).listen(0, "127.0.0.1")
    await once(gate, "listening")
    try {
      await fixture(async (config) => {
        const uri = new URL(upstream)
        uri.hostname = "127.0.0.1"
        uri.port = String(gate.address().port)
        uri.searchParams.set("directConnection", "true")
        const gatedConfig = {
          ...config,
          database: {
            ...config.database,
            uri: uri.href,
            options: { serverSelectionTimeoutMS: 250 },
          },
        }
        const { client } = getDatabase(gatedConfig.database)
        clients.add(client)
        let topologies = 0
        client.on("topologyOpening", () => topologies++)
        const setup = createSetupService(gatedConfig, policy, {
          supportedLocales: ["ar", "en"],
        })
        await assert.rejects(
          setup.status(),
          (error) => error.name === "MongoServerSelectionError"
        )
        assert.equal(topologies, 1)
        available = true
        assert.deepEqual(
          await Promise.all([setup.status(), setup.status(), setup.status()]),
          ["closed", "closed", "closed"]
        )
        assert.equal(
          topologies,
          2,
          "Concurrent recovery shares one new topology"
        )
        await client.close()
      })
    } finally {
      for (const socket of sockets) socket.destroy()
      await new Promise((resolve) => gate.close(resolve))
    }
  }
)

test(
  "real setup: invalid input preserves setup and creates no account",
  live,
  async () => {
    await fixture(async (config, db) => {
      const setup = createSetupService(config, policy, {
        supportedLocales: ["ar", "en"],
      })
      const { session } = await setup.exchange(await setup.issue(), "fixture")
      for (const [change, code] of [
        [{ timeZone: "invalid/timezone" }, "INVALID_TIME_ZONE"],
        [{ defaultLocale: "invalid" }, "INVALID_LOCALE"],
        [{ password: "short" }, "PASSWORD_TOO_SHORT"],
        [
          { password: "x".repeat(config.password.maxLength + 1) },
          "PASSWORD_TOO_LONG",
        ],
      ]) {
        await assert.rejects(
          setup.complete(session, { ...input, ...change }, "fixture"),
          (error) => (error.body?.code ?? error.code) === code
        )
        assert.equal(await db.collection("user").countDocuments(), 0)
        assert.equal(await db.collection("account").countDocuments(), 0)
        assert.equal(await setup.status(session), "ready")
      }
      await setup.complete(
        session,
        { ...input, timeZone: `  ${input.timeZone}  ` },
        "fixture"
      )
      assert.equal(await setup.status(session), "closed")
    })
  }
)

test(
  "real setup: token consumption, concurrent completion and permanent closure",
  live,
  async () => {
    await fixture(async (config, db) => {
      const setup = createSetupService(config, policy, {
        supportedLocales: ["ar", "en"],
      })
      const raw = await setup.issue()
      assert.equal(await setup.status(), "token-required")
      await assert.rejects(setup.issue())
      const { session } = await setup.exchange(raw, "fixture")
      await assert.rejects(setup.exchange(raw, "fixture"))
      assert.equal(await setup.status(session), "ready")
      const results = await Promise.allSettled([
        setup.complete(session, input, "fixture"),
        setup.complete(
          session,
          { ...input, email: "other@example.test" },
          "fixture"
        ),
      ])
      assert.equal(
        results.filter((result) => result.status === "fulfilled").length,
        1
      )
      assert.equal(await db.collection("user").countDocuments(), 1)
      assert.equal(await db.collection("account").countDocuments(), 1)
      assert.equal(
        await db.collection(ACCESS_GRANTS_COLLECTION).countDocuments(),
        1
      )
      const installation = await db
        .collection(INSTALLATION_COLLECTION)
        .findOne({})
      assert.equal(installation.status, "complete")
      assert.equal(installation.storeName, input.storeName)
      assert.equal(await setup.status(session), "closed")
      await assert.rejects(setup.issue())
      await assert.rejects(setup.complete(session, input, "fixture"))
      await db.collection("user").deleteMany({})
      await assert.rejects(setup.issue())
    })
  }
)

for (const stage of ["after-user", "after-grant", "after-installation"]) {
  test(
    `real setup: failure ${stage} rolls back every ownership write`,
    live,
    async () => {
      await fixture(async (config, db) => {
        const setup = createSetupService(config, policy, {
          supportedLocales: ["ar", "en"],
          checkpoint: (current) => {
            if (current === stage) throw new Error("Injected fixture failure")
          },
        })
        const { session } = await setup.exchange(await setup.issue(), "fixture")
        await assert.rejects(setup.complete(session, input, "fixture"))
        assert.equal(await db.collection("user").countDocuments(), 0)
        assert.equal(await db.collection("account").countDocuments(), 0)
        assert.equal(
          await db.collection(ACCESS_GRANTS_COLLECTION).countDocuments(),
          0
        )
        const installation = await db
          .collection(INSTALLATION_COLLECTION)
          .findOne({})
        assert.equal(installation.status, "pending")
        assert.equal(installation.ownerId, undefined)
        assert.equal(await setup.status(session), "ready")
        const recovered = createSetupService(config, policy, {
          supportedLocales: ["ar", "en"],
        })
        const result = await recovered.complete(session, input, "fixture")
        assert.ok(result.ownerId)
        assert.equal(await recovered.status(session), "closed")
      })
    }
  )
}

test(
  "real setup: expired token is rejected before TTL cleanup",
  live,
  async () => {
    await fixture(async (config, db) => {
      const setup = createSetupService(config, policy, {
        supportedLocales: ["ar", "en"],
      })
      const raw = await setup.issue()
      await db
        .collection(INSTALLATION_COLLECTION)
        .updateOne({}, { $set: { tokenExpiresAt: new Date(0) } })
      await assert.rejects(setup.exchange(raw, "fixture"))
      assert.equal(await db.collection("user").countDocuments(), 0)
    })
  }
)
