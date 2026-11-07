import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { betterAuth } from "better-auth"
import { getDatabase } from "@workspace/database/server"
import { createAdminAuth } from "../src/server.ts"
import { initializeAuthDatabase } from "../src/initialize.ts"
import { ADMIN_ACCESS, ACCESS_GRANTS_COLLECTION } from "../src/access.ts"
import {
  createRateLimitStorage,
  RATE_LIMIT_COLLECTION,
} from "../src/rate-limit.ts"

test("database clients share pools across database names and option ordering", async () => {
  const database = {
    uri: "mongodb://localhost:27017/",
    name: "pool_fixture_a",
    options: { maxPoolSize: 3, maxConnecting: 1 },
  }
  const first = getDatabase(database)
  const second = getDatabase({
    ...database,
    name: "pool_fixture_b",
    options: { maxConnecting: 1, maxPoolSize: 3 },
  })
  const different = getDatabase({
    ...database,
    options: { ...database.options, maxPoolSize: 4 },
  })
  try {
    assert.equal(first.client, second.client)
    assert.equal(first.client.readPreference.mode, "primary")
    assert.notEqual(first.db.databaseName, second.db.databaseName)
    assert.notEqual(first.client, different.client)
  } finally {
    await first.client.close()
    await different.client.close()
  }
})

test(
  "real MongoDB: session audience, fresh grants and concurrent request limits",
  {
    skip: !process.env.MONGODB_TEST_URI && "MONGODB_TEST_URI is not configured",
  },
  async () => {
    const name = `storeapp_auth_test_${randomUUID().replaceAll("-", "")}`
    const config = {
      origin: "http://localhost:3001",
      secret: randomUUID() + randomUUID(),
      cookiePrefix: "test-admin",
      database: {
        uri: process.env.MONGODB_TEST_URI,
        name,
        options: { serverSelectionTimeoutMS: 5000 },
      },
      session: { expiresIn: 86400, updateAge: 3600 },
      password: { minLength: 12, maxLength: 128 },
      rateLimit: {
        window: 60,
        max: 60,
        signInWindow: 60,
        signInMax: 5,
        trustedIpHeader: "x-test-client-ip",
      },
    }
    const { db, client } = getDatabase(config.database)
    try {
      await initializeAuthDatabase(config)
      const service = createAdminAuth(config)
      // Registration is enabled only on an isolated fixture instance to seed a normal user.
      const fixtureAuth = betterAuth({
        ...service.auth.options,
        emailAndPassword: {
          ...service.auth.options.emailAndPassword,
          disableSignUp: false,
          autoSignIn: false,
        },
        hooks: undefined,
        plugins: [],
      })
      const credentials = {
        name: "Fixture",
        email: "fixture@example.test",
        password: randomUUID(),
      }
      const result = await fixtureAuth.api.signUpEmail({ body: credentials })
      const userId = result.user.id

      async function login(authService) {
        const response = await authService.signIn(
          new Headers({
            origin: config.origin,
            "Content-Type": "multipart/form-data; boundary=original-action",
            "content-length": "10000",
            "x-test-client-ip": "127.0.0.1",
          }),
          {
            email: credentials.email,
            password: credentials.password,
          }
        )
        assert.equal(response.status, 200)
        const cookies = response.headers
          .getSetCookie()
          .map((value) => value.split(";")[0])
          .join("; ")
        assert.ok(cookies)
        return new Headers({ cookie: cookies })
      }
      const headers = await login(service)
      assert.deepEqual(await service.getAccess(headers), {
        status: "forbidden",
      })
      const grants = db.collection(ACCESS_GRANTS_COLLECTION)
      await grants.insertOne({
        userId,
        capabilities: [ADMIN_ACCESS],
        disabled: false,
      })
      assert.deepEqual(await service.getAccess(headers), {
        status: "authorized",
        userId,
      })
      await grants.updateOne({ userId }, { $set: { disabled: true } })
      assert.deepEqual(await service.getAccess(headers), {
        status: "forbidden",
      })

      const other = createAdminAuth({
        ...config,
        cookiePrefix: "test-storefront",
      })
      const otherHeaders = await login(other)
      // Even with the same signing secret, renaming the cookie cannot cross audiences.
      const renamed = new Headers({
        cookie: otherHeaders
          .get("cookie")
          .replaceAll("test-storefront.", "test-admin."),
      })
      assert.deepEqual(await service.getAccess(renamed), {
        status: "unauthenticated",
      })

      const logoutRequest = (origin) =>
        new Request(`${config.origin}/api/auth/sign-out`, {
          method: "POST",
          headers: {
            cookie: headers.get("cookie"),
            origin,
            "Content-Type": "application/json",
            "x-test-client-ip": "127.0.0.1",
          },
          body: JSON.stringify({}),
        })
      const rejectedLogout = await service.signOut(
        logoutRequest("https://untrusted.example.test").headers
      )
      assert.equal(rejectedLogout.status, 403)
      assert.ok(await service.auth.api.getSession({ headers }))
      const logout = await service.signOut(logoutRequest(config.origin).headers)
      assert.equal(logout.status, 200)
      assert.equal((await logout.json()).success, true)
      assert.ok(
        logout.headers
          .getSetCookie()
          .some((cookie) => cookie.includes("Max-Age=0"))
      )
      assert.deepEqual(await service.getAccess(headers), {
        status: "unauthenticated",
      })
      assert.ok(await other.auth.api.getSession({ headers: otherHeaders }))

      // Server Action dispatch and direct HTTP share the same network/account budget.
      for (let attempt = 0; attempt < config.rateLimit.signInMax; attempt++) {
        const request = new Request(`${config.origin}/api/auth/sign-in/email`, {
          method: "POST",
          headers: {
            origin: config.origin,
            "Content-Type": "application/json",
            "x-test-client-ip": "127.0.0.1",
          },
          body: JSON.stringify({
            email: credentials.email,
            password: "incorrect-fixture-password",
          }),
        })
        const response =
          attempt % 2 === 0
            ? await service.signIn(request.headers, {
                email: credentials.email,
                password: "incorrect-fixture-password",
              })
            : await service.auth.handler(request)
        assert.equal(
          response.status,
          attempt === config.rateLimit.signInMax - 1 ? 429 : 401
        )
      }

      const limiter = createRateLimitStorage(
        db,
        config.secret,
        "concurrency-fixture"
      )
      const results = await Promise.all(
        Array.from({ length: 20 }, () =>
          limiter.consume("fixture", { window: 60, max: 5 })
        )
      )
      assert.equal(results.filter((result) => result.allowed).length, 5)
      // Expiry must work while the document still exists, before TTL cleanup.
      await db
        .collection(RATE_LIMIT_COLLECTION)
        .updateMany({}, { $set: { resetAt: new Date(0) } })
      assert.equal(
        (await limiter.consume("fixture", { window: 60, max: 5 })).allowed,
        true
      )
    } finally {
      // Only the test-created namespace is eligible for cleanup.
      assert.match(name, /^storeapp_auth_test_[a-f0-9]+$/)
      try {
        await db.dropDatabase()
      } finally {
        await client.close()
      }
    }
  }
)
