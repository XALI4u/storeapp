import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test, { after } from "node:test"
import { betterAuth } from "better-auth"
import { ObjectId } from "mongodb"
import { getDatabase } from "@workspace/database/server"
import { createAdminAuth, createCustomerAuth } from "../src/server.ts"
import { initializeAuthDatabase } from "../src/initialize.ts"
import { CAPABILITIES as C, OWNER_CAPABILITIES } from "../src/access.ts"
import { prepareEmailOtp } from "../src/otp.ts"
import {
  INSTALLATION_COLLECTION,
  INSTALLATION_KEY,
} from "../src/setup/schema.ts"

const live = {
  skip: !process.env.MONGODB_TEST_URI && "MONGODB_TEST_URI is not configured",
}

test(
  "customer registration and profile updates never grant administrative authority",
  live,
  async () => {
    await fixture(async ({ config, service, db, login }) => {
      const customer = createCustomerAuth({
        ...config,
        cookiePrefix: "registration-customer",
      })
      const input = {
        name: "Customer",
        email: "new@example.test",
        username: "newcustomer",
        password: randomUUID(),
      }
      const headers = new Headers({
        origin: config.origin,
        "x-test-ip": "127.0.0.10",
      })
      assert.equal((await customer.signUp(headers, input)).status, 403)
      await db
        .collection(INSTALLATION_COLLECTION)
        .insertOne({ key: INSTALLATION_KEY, status: "complete" })
      for (const extra of [
        { role: "admin" },
        { capabilities: OWNER_CAPABILITIES },
        { phoneNumber: "+15550000111" },
        { emailVerified: true },
        { data: { role: "admin" } },
      ]) {
        const response = await customer.signUp(headers, { ...input, ...extra })
        assert.equal(response.status, 400)
      }
      const response = await customer.signUp(headers, input)
      assert.equal(response.status, 200, await response.clone().text())
      const account = (await response.json()).user
      assert.equal(await db.collection("accessGrants").countDocuments(), 0)
      assert.equal((await service.signUp(headers, input)).status, 404)
      const sessionHeaders = await login(input, customer)
      await customer.updateProfile(sessionHeaders, {
        name: "Updated",
        username: "updatedcustomer",
      })
      assert.equal(
        (await customer.getAccount(sessionHeaders)).username,
        "updatedcustomer"
      )
      await assert.rejects(
        customer.updateProfile(sessionHeaders, {
          name: "Injected",
          role: "admin",
        })
      )
      await assert.rejects(customer.listUsers(sessionHeaders, 0, 20))
      await assert.rejects(customer.listApiKeys(sessionHeaders, 0, 20))
      await db
        .collection("user")
        .updateOne(
          { _id: new ObjectId(account.id) },
          { $set: { banned: true } }
        )
      assert.equal(await customer.getAccount(sessionHeaders), null)
      await assert.rejects(
        customer.updateProfile(sessionHeaders, { name: "Rejected" })
      )
    })
  }
)

test(
  "management services return safe views and revoke the selected session",
  live,
  async () => {
    await fixture(async ({ service, db, user, login }) => {
      const owner = await user("manager"),
        target = await user("target")
      const headers = await login(owner),
        targetHeaders = await login(target)
      await db.collection("accessGrants").insertOne({
        userId: owner.id,
        capabilities: OWNER_CAPABILITIES,
        disabled: false,
      })
      const result = await service.listUsers(headers, 0, 1)
      assert.equal(result.users.length, 1)
      assert.equal(result.total, 2)
      assert.deepEqual(
        Object.keys(result.users[0]).sort(),
        ["banned", "email", "id", "name", "username"].sort()
      )
      const sessions = await service.listUserSessions(headers, target.id)
      assert.ok(sessions.length > 0)
      assert.ok(sessions.every((session) => !("token" in session)))
      await db
        .collection("accessGrants")
        .updateOne(
          { userId: owner.id },
          { $set: { capabilities: [C.access, C.sessionsRevoke] } }
        )
      await assert.rejects(service.listUserSessions(headers, target.id))
      await service.revokeUserSession(headers, target.id, sessions[0].id)
      assert.equal(await service.getAccount(targetHeaders), null)
      await db
        .collection("accessGrants")
        .updateOne(
          { userId: owner.id },
          { $set: { capabilities: OWNER_CAPABILITIES } }
        )
      const key = await service.issueApiKey(headers, [C.usersRead])
      const keys = await service.listApiKeys(headers, 0, 20)
      assert.equal(keys.total, 1)
      assert.equal(keys.keys[0].id, key.id)
      assert.ok(!JSON.stringify(keys).includes(key.key))
      assert.ok(!("key" in keys.keys[0]))
      await assert.rejects(service.listUsers(headers, 0, 100000))
      await db.collection("accessGrants").deleteOne({ userId: owner.id })
      await assert.rejects(service.updateProfile(headers, { name: "Denied" }))
    })
  }
)
const clients = new Set()
test(
  "revoking and restoring admin access preserves the existing login session",
  live,
  async () => {
    await fixture(async ({ service, db, user, login }) => {
      const account = await user("access-refresh")
      const headers = await login(account)
      await db.collection("accessGrants").insertOne({
        userId: account.id,
        capabilities: [C.access],
        disabled: false,
      })
      assert.equal((await service.getAccess(headers)).status, "authorized")
      await db
        .collection("accessGrants")
        .updateOne(
          { userId: account.id },
          { $pull: { capabilities: C.access } }
        )
      assert.equal((await service.getAccess(headers)).status, "forbidden")
      assert.ok(await service.getAccount(headers))
      await db
        .collection("accessGrants")
        .updateOne(
          { userId: account.id },
          { $addToSet: { capabilities: C.access } }
        )
      assert.equal((await service.getAccess(headers)).status, "authorized")
    })
  }
)
after(async () => {
  for (const client of clients) await client.close()
})
test(
  "grant administrators manage registered capabilities they do not personally hold",
  live,
  async () => {
    await fixture(async ({ service, user, login, db }) => {
      const manager = await user("grant-manager")
      const target = await user("grant-target")
      const grants = db.collection("accessGrants")
      const managerial = [C.access, C.usersRead, C.grantsWrite]
      await grants.insertMany([
        { userId: manager.id, disabled: false, capabilities: managerial },
        {
          userId: target.id,
          disabled: false,
          capabilities: OWNER_CAPABILITIES,
        },
      ])
      const headers = await login(manager)
      assert.deepEqual(
        (await service.getUser(headers, target.id)).capabilities,
        OWNER_CAPABILITIES
      )
      await service.setCapabilities(headers, target.id, [
        C.access,
        C.categoriesPublish,
      ])
      assert.deepEqual(
        (await grants.findOne({ userId: target.id })).capabilities,
        [C.access, C.categoriesPublish]
      )
      await service.setCapabilities(headers, target.id, OWNER_CAPABILITIES)
      assert.deepEqual(
        (await grants.findOne({ userId: target.id })).capabilities,
        OWNER_CAPABILITIES
      )
      assert.deepEqual(await service.getCapabilities(headers), managerial)
      await assert.rejects(
        service.setCapabilities(headers, target.id, ["arbitrary:root"])
      )

      // Removing the management grant takes effect with the same existing session.
      await grants.updateOne(
        { userId: manager.id },
        { $pull: { capabilities: C.grantsWrite } }
      )
      await assert.rejects(service.setCapabilities(headers, target.id, []))
      assert.deepEqual(
        (await grants.findOne({ userId: target.id })).capabilities,
        OWNER_CAPABILITIES
      )
    })
  }
)

async function fixture(run, beforeInitialize) {
  const name = `storeapp_identity_test_${randomUUID().replaceAll("-", "")}`
  const config = {
    origin: "http://localhost:3001",
    secret: randomUUID() + randomUUID(),
    cookiePrefix: "identity-admin",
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
      signInMax: 20,
      trustedIpHeader: "x-test-ip",
    },
    apiKeys: { expiresIn: 86400, rateWindow: 60000, rateMax: 100 },
    localization: {
      locales: ["ar", "en"],
      defaultLocale: "ar",
      cookieName: "test-locale",
    },
  }
  const { db, client } = getDatabase(config.database)
  clients.add(client)
  try {
    await beforeInitialize?.(db)
    await initializeAuthDatabase(config)
    const service = createAdminAuth(config)
    const seeder = betterAuth({
      ...service.auth.options,
      hooks: undefined,
      plugins: [],
      emailAndPassword: {
        ...service.auth.options.emailAndPassword,
        disableSignUp: false,
        autoSignIn: false,
      },
    })
    async function user(label) {
      const body = {
        name: label,
        email: `${label}@example.test`,
        password: randomUUID(),
      }
      const { user } = await seeder.api.signUpEmail({ body })
      return { ...user, password: body.password }
    }
    async function login(user, target = service) {
      const response = await target.signIn(
        new Headers({ origin: config.origin, "x-test-ip": "127.0.0.1" }),
        user
      )
      assert.equal(response.status, 200, await response.clone().text())
      return new Headers({
        origin: config.origin,
        cookie: response.headers
          .getSetCookie()
          .map((v) => v.split(";")[0])
          .join("; "),
      })
    }
    await run({ config, db, service, user, login })
  } finally {
    assert.match(name, /^storeapp_identity_test_[a-f0-9]+$/)
    await db.dropDatabase()
  }
}

test(
  "identity: central grants protect HTTP, auth.api, keys, bans and customer sessions",
  live,
  async () => {
    await fixture(async ({ config, db, service, user, login }) => {
      const owner = await user("owner")
      const customer = await user("customer")
      const headers = await login(owner)
      const customerHeaders = await login(customer)
      const grants = db.collection("accessGrants")
      await grants.insertOne({
        userId: owner.id,
        capabilities: [C.access],
        disabled: false,
      })
      await db
        .collection("user")
        .updateOne(
          { _id: new ObjectId(customer.id) },
          { $set: { role: "admin", permissions: OWNER_CAPABILITIES } }
        )
      await assert.rejects(
        service.auth.api.listUsers({ headers: customerHeaders, query: {} })
      )
      await assert.rejects(service.auth.api.listUsers({ headers, query: {} }))
      await assert.rejects(service.issueApiKey(headers, [C.usersRead]))
      await assert.rejects(
        service.auth.api.createApiKey({
          body: {
            userId: owner.id,
            permissions: { capability: [C.usersRead] },
          },
        })
      )
      await assert.rejects(
        service.auth.api.setRole({
          headers,
          body: { userId: customer.id, role: "admin" },
        })
      )
      await assert.rejects(
        service.auth.api.signUpEmail({
          body: {
            email: "injected@example.test",
            password: randomUUID(),
            name: "Injected",
            role: "admin",
          },
        })
      )
      for (const path of [
        "/api-key/create",
        "/email-otp/send-verification-otp",
        "/phone-number/send-otp",
        "/admin/set-role",
        "/mcp/authorize",
      ]) {
        const response = await service.auth.handler(
          new Request(`${config.origin}/api/auth${path}`, {
            method: "POST",
            headers: {
              ...Object.fromEntries(headers),
              "content-type": "application/json",
            },
            body: "{}",
          })
        )
        assert.equal(response.status, 404, path)
      }
      await grants.updateOne(
        { userId: owner.id },
        { $set: { capabilities: OWNER_CAPABILITIES } }
      )
      assert.equal(
        (await service.auth.api.listUsers({ headers, query: {} })).users.length,
        2
      )
      await service.setCapabilities(headers, customer.id, [C.access])
      await assert.rejects(
        service.setCapabilities(
          customerHeaders,
          customer.id,
          OWNER_CAPABILITIES
        )
      )
      await assert.rejects(
        service.setCapabilities(headers, customer.id, ["arbitrary:root"])
      )
      const issued = await service.issueApiKey(headers, [C.usersRead])
      await service.setCapabilities(headers, customer.id, [
        C.access,
        C.keysRevoke,
      ])
      await assert.rejects(service.revokeApiKey(customerHeaders, issued.id))
      const stored = await db
        .collection("apikey")
        .findOne({ _id: new ObjectId(issued.id) })
      assert.ok(stored)
      assert.notEqual(stored.key, issued.key)
      assert.equal(
        (await service.authorizeApiKey(issued.key, C.usersRead)).status,
        "authorized"
      )
      assert.equal(
        (await service.authorizeApiKey(issued.key, C.usersBan)).status,
        "forbidden"
      )
      assert.equal(
        (await service.getAccess(new Headers({ "x-api-key": issued.key })))
          .status,
        "unauthenticated"
      )
      await assert.rejects(
        service.auth.api.verifyApiKey({ body: { key: issued.key } })
      )
      await grants.updateOne(
        { userId: owner.id },
        { $pull: { capabilities: C.keysIssue } }
      )
      assert.equal(
        (await service.authorizeApiKey(issued.key, C.usersRead)).status,
        "forbidden"
      )
      await grants.updateOne(
        { userId: owner.id },
        { $addToSet: { capabilities: C.keysIssue } }
      )
      await db
        .collection("user")
        .updateOne({ _id: new ObjectId(owner.id) }, { $set: { banned: true } })
      assert.equal((await service.getAccess(headers)).status, "forbidden")
      assert.equal(
        (await service.authorizeApiKey(issued.key, C.usersRead)).status,
        "forbidden"
      )
      await assert.rejects(service.auth.api.listUsers({ headers, query: {} }))
      await db
        .collection("user")
        .updateOne({ _id: new ObjectId(owner.id) }, { $set: { banned: false } })
      await service.revokeApiKey(headers, issued.id)
      assert.notEqual(
        (await service.authorizeApiKey(issued.key, C.usersRead)).status,
        "authorized"
      )
      const customerService = createCustomerAuth({
        ...config,
        cookiePrefix: "identity-customer",
      })
      const otherHeaders = await login(owner, customerService)
      assert.equal(
        (await customerService.getAccess(otherHeaders)).status,
        "forbidden"
      )
      await assert.rejects(
        customerService.auth.api.listUsers({ headers: otherHeaders, query: {} })
      )
      await assert.rejects(
        customerService.issueApiKey(otherHeaders, [C.usersRead])
      )
      const renamed = new Headers({
        cookie: otherHeaders
          .get("cookie")
          .replaceAll("identity-customer.", "identity-admin."),
      })
      assert.equal((await service.getAccess(renamed)).status, "unauthenticated")
      await assert.rejects(service.auth.api.getSession({ headers: renamed }))
      const wrongAudience = await service.auth.handler(
        new Request(`${config.origin}/api/auth/get-session`, {
          headers: renamed,
        })
      )
      assert.equal(wrongAudience.status, 401)
      await grants.updateOne(
        { userId: owner.id },
        { $pull: { capabilities: C.access } }
      )
      assert.equal((await service.getAccess(headers)).status, "forbidden")
      await assert.rejects(service.auth.api.listUsers({ headers, query: {} }))
    })
  }
)

test(
  "username sign-in shares email limits; login preference is audience scoped",
  live,
  async () => {
    await fixture(async ({ config, db, service, user }) => {
      const account = await user("alias")
      await db
        .collection("user")
        .updateOne(
          { _id: new ObjectId(account.id) },
          { $set: { username: "alias" } }
        )
      const request = (password) =>
        new Request(`${config.origin}/api/auth/sign-in/username`, {
          method: "POST",
          headers: {
            origin: config.origin,
            "content-type": "application/json",
            "x-test-ip": "127.0.0.1",
          },
          body: JSON.stringify({ username: "ALIAS", password }),
        })
      const response = await service.auth.handler(request(account.password))
      assert.equal(response.status, 200)
      assert.ok(
        response.headers
          .getSetCookie()
          .some((cookie) =>
            cookie.startsWith(`${config.cookiePrefix}.last-login-method=`)
          )
      )
      const limited = createAdminAuth({
        ...config,
        rateLimit: { ...config.rateLimit, signInMax: 2 },
      })
      const rejected = await limited.auth.handler(request("wrong-password"))
      assert.equal(rejected.status, 401)
      await assert.rejects(
        limited.auth.api.signInEmail({
          headers: new Headers({ "x-test-ip": "127.0.0.1" }),
          body: { email: account.email, password: account.password },
        }),
        (error) => error.statusCode === 429
      )
      const available = await service.auth.handler(
        new Request(`${config.origin}/api/auth/is-username-available`, {
          method: "POST",
        })
      )
      assert.equal(available.status, 404)
    })
  }
)

test(
  "identity indexes: legacy missing/null values and adapter writes retain uniqueness",
  live,
  async () => {
    await fixture(
      async ({ config, db, service, user }) => {
        await initializeAuthDatabase(config)
        await user("first")
        await user("second")
        const adapter = (await service.auth.$context).adapter
        const create = (username, phoneNumber) =>
          adapter.create({
            model: "user",
            data: {
              name: "Fixture",
              email: `${randomUUID()}@example.test`,
              emailVerified: false,
              createdAt: new Date(),
              updatedAt: new Date(),
              ...(username ? { username } : {}),
              ...(phoneNumber ? { phoneNumber } : {}),
            },
          })
        await create("unique", "+15550000001")
        await assert.rejects(create("unique"), (error) => error.code === 11000)
        await assert.rejects(
          create("other", "+15550000001"),
          (error) => error.code === 11000
        )
        const results = await Promise.allSettled([
          create("racing"),
          create("racing"),
        ])
        assert.equal(results.filter((r) => r.status === "fulfilled").length, 1)
        for (const field of ["username", "phoneNumber"]) {
          const index = (await db.collection("user").indexes()).find(
            (i) => i.key[field] === 1
          )
          assert.equal(index.unique, true)
          assert.deepEqual(index.partialFilterExpression, {
            [field]: { $type: "string" },
          })
        }
      },
      async (db) => {
        await db.collection("user").insertMany([
          {
            email: "legacy1@example.test",
            username: null,
            phoneNumber: null,
          },
          { email: "legacy2@example.test" },
          { email: "legacy3@example.test" },
        ])
      }
    )
  }
)

test(
  "identity indexes: ordinary unique indexes migrate before lazy adapter DDL",
  live,
  async () => {
    await fixture(
      async ({ config, db, user }) => {
        await user("another")
        await initializeAuthDatabase(config)
        assert.equal(await db.collection("user").countDocuments(), 2)
      },
      async (db) => {
        await db.collection("user").insertOne({ email: "legacy@example.test" })
        await db
          .collection("user")
          .createIndex({ username: 1 }, { unique: true })
        await db
          .collection("user")
          .createIndex({ phoneNumber: 1 }, { unique: true })
      }
    )
  }
)

test(
  "identity migration rejects duplicates and noncanonical values without rewriting accounts",
  live,
  async () => {
    for (const values of [
      ["duplicate", "duplicate"],
      ["UPPERCASE", "lowercase"],
      [[null, "invalid-array"], "lowercase"],
    ]) {
      await assert.rejects(
        fixture(
          async () =>
            assert.fail("migration should refuse conflicting identities"),
          async (db) => {
            await db.collection("user").insertMany(
              values.map((username, index) => ({
                username,
                email: `legacy${index}@example.test`,
              }))
            )
          }
        ),
        /IDENTITY_MIGRATION_(DUPLICATE|INVALID)_username/
      )
    }
  }
)

test(
  "email OTP preparation: hashed codes, no signup, bounded concurrent guesses and single use",
  live,
  async () => {
    await fixture(async ({ service, user, db }) => {
      const account = await user("otp")
      const deliveries = []
      const otp = prepareEmailOtp(
        {
          async send(message) {
            deliveries.push(message)
          },
        },
        {
          length: 6,
          expiresIn: 300,
          allowedAttempts: 3,
          resendWindow: 60,
          resendMax: 3,
        }
      )
      // Explicitly isolated test transport; never installed by either runtime surface.
      const auth = betterAuth({
        ...service.auth.options,
        hooks: undefined,
        plugins: [otp],
      })
      const send = () =>
        auth.api.sendVerificationOTP({
          body: { email: account.email, type: "sign-in" },
        })
      await send()
      const message = deliveries.at(-1)
      const stored = await db
        .collection("verification")
        .findOne({ identifier: { $regex: account.email } })
      assert.ok(stored)
      assert.ok(!stored.value.includes(message.otp))
      const attempts = await Promise.allSettled(
        Array.from({ length: 8 }, () =>
          auth.api.signInEmailOTP({
            body: { email: account.email, otp: "invalid" },
          })
        )
      )
      assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 0)
      await assert.rejects(
        auth.api.signInEmailOTP({
          body: { email: account.email, otp: message.otp },
        })
      )
      await send()
      const current = deliveries.at(-1)
      const consume = await Promise.allSettled(
        [0, 1].map(() =>
          auth.api.signInEmailOTP({
            body: { email: account.email, otp: current.otp },
          })
        )
      )
      assert.equal(consume.filter((a) => a.status === "fulfilled").length, 1)
      const count = await db.collection("user").countDocuments()
      await auth.api.sendVerificationOTP({
        body: { email: "missing@example.test", type: "sign-in" },
      })
      assert.equal(await db.collection("user").countDocuments(), count)
      assert.ok(!deliveries.some((m) => m.email === "missing@example.test"))
      await send()
      const expired = deliveries.at(-1)
      await db
        .collection("verification")
        .updateMany({}, { $set: { expiresAt: new Date(0) } })
      await assert.rejects(
        auth.api.signInEmailOTP({
          body: { email: account.email, otp: expired.otp },
        })
      )
      for (let index = 0; index < 4; index++) {
        const response = await auth.handler(
          new Request(
            `${service.auth.options.baseURL}/api/auth/email-otp/send-verification-otp`,
            {
              method: "POST",
              headers: {
                origin: service.auth.options.baseURL,
                "content-type": "application/json",
                "x-test-ip": "127.0.0.2",
              },
              body: JSON.stringify({ email: account.email, type: "sign-in" }),
            }
          )
        )
        assert.equal(response.status, index === 3 ? 429 : 200)
      }
    })
  }
)
