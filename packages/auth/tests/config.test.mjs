import assert from "node:assert/strict"
import test from "node:test"
import { readAuthConfig, AuthConfigurationError } from "../src/config.ts"

// Isolated test configuration; never loaded by application runtime.
const fixture = {
  NODE_ENV: "development",
  ADMIN_URL: "http://localhost:3001",
  MONGODB_URI: "mongodb://localhost:27017",
  MONGODB_DATABASE: "auth_test",
  AUTH_SECRET: "isolated-test-secret-not-for-production",
  AUTH_SESSION_EXPIRES_IN_SECONDS: "86400",
  AUTH_SESSION_UPDATE_AGE_SECONDS: "3600",
  AUTH_PASSWORD_MIN_LENGTH: "12",
  AUTH_PASSWORD_MAX_LENGTH: "128",
  AUTH_RATE_LIMIT_WINDOW_SECONDS: "60",
  AUTH_RATE_LIMIT_MAX_REQUESTS: "60",
  AUTH_SIGN_IN_WINDOW_SECONDS: "60",
  AUTH_SIGN_IN_MAX_REQUESTS: "5",
}
const options = { originKey: "ADMIN_URL", cookiePrefix: "test-admin" }

test("configuration failures identify the field without exposing its value", () => {
  const secret = "https://private-user:private-password@example.test"
  assert.throws(
    () => readAuthConfig({ ...fixture, ADMIN_URL: secret }, options),
    (error) => {
      assert.equal(error.field, "ADMIN_URL")
      assert.ok(!JSON.stringify(error).includes("private-password"))
      assert.ok(!error.message.includes(secret))
      return error instanceof AuthConfigurationError
    }
  )
})

test("missing policy values and insecure production origins are rejected", () => {
  for (const values of [
    { AUTH_SECRET: "short" },
    { AUTH_SIGN_IN_MAX_REQUESTS: "" },
    {
      AUTH_SESSION_UPDATE_AGE_SECONDS: fixture.AUTH_SESSION_EXPIRES_IN_SECONDS,
    },
    { AUTH_PASSWORD_MAX_LENGTH: "8" },
    { AUTH_API_KEY_RATE_MAX: "5" },
    { AUTH_API_KEY_EXPIRES_IN_SECONDS: "" },
    { ADMIN_URL: "https://example.test/login" },
    { ADMIN_URL: "https://user:password@example.test" },
    { NODE_ENV: "production", ADMIN_URL: "http://example.test" },
    { NODE_ENV: "production", ADMIN_URL: "https://example.test" },
  ]) {
    assert.throws(
      () => readAuthConfig({ ...fixture, ...values }, options),
      AuthConfigurationError
    )
  }
})

test("MongoDB environment options are forwarded and invalid budgets fail closed", () => {
  const config = readAuthConfig(
    {
      ...fixture,
      MONGODB_MAX_POOL_SIZE: "12",
      MONGODB_MIN_POOL_SIZE: "2",
      MONGODB_WAIT_QUEUE_TIMEOUT_MS: "2000",
    },
    options
  )
  assert.deepEqual(config.database.options, {
    maxPoolSize: 12,
    minPoolSize: 2,
    waitQueueTimeoutMS: 2000,
  })
  for (const values of [
    { MONGODB_MAX_POOL_SIZE: "" },
    { MONGODB_MAX_POOL_SIZE: "2", MONGODB_MIN_POOL_SIZE: "3" },
  ])
    assert.throws(() => readAuthConfig({ ...fixture, ...values }, options))
})

test("explicit production configuration preserves the operator's policy", () => {
  const config = readAuthConfig(
    {
      ...fixture,
      NODE_ENV: "production",
      ADMIN_URL: "https://example.test",
      AUTH_TRUSTED_IP_HEADER: "X-Real-IP",
    },
    options
  )
  assert.equal(config.origin, "https://example.test")
  assert.equal(config.cookiePrefix, "test-admin")
  assert.equal(config.rateLimit.trustedIpHeader, "x-real-ip")
  assert.equal(config.rateLimit.signInMax, 5)
})

test("local production builds accept HTTP loopback and a local database without a proxy", () => {
  for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
    const origin = `http://${host}:3001`
    const config = readAuthConfig(
      {
        ...fixture,
        NODE_ENV: "production",
        ADMIN_URL: origin,
        MONGODB_URI: `mongodb://${host}:27017/?replicaSet=rs0`,
      },
      options
    )
    assert.equal(config.origin, origin)
    assert.equal(config.rateLimit.trustedIpHeader, undefined)
    assert.equal(config.rateLimit.signInMax, 5)
  }
})

test("local HTTP does not bypass the deployed or setup-issuer origin policy", () => {
  const local = { ...fixture, NODE_ENV: "production" }
  for (const env of [
    { ...local, VERCEL: "1" },
    { ...local, CI: "1" },
    { ...local, ADMIN_URL: "http://localhost.example.test" },
    { ...local, MONGODB_URI: "mongodb://remote.example.test:27017" },
    {
      ...local,
      MONGODB_URI: "mongodb://localhost:27017,remote.example.test:27017",
    },
  ]) {
    assert.throws(() => readAuthConfig(env, options), {
      name: "AuthConfigurationError",
      field: "ADMIN_URL",
    })
  }
  assert.throws(
    () => readAuthConfig(local, { ...options, usage: "setup-issuer" }),
    { name: "AuthConfigurationError", field: "ADMIN_URL" }
  )
})

test("setup issuer does not require an HTTP ingress header or a test database", () => {
  const production = {
    ...fixture,
    NODE_ENV: "production",
    ADMIN_URL: "https://admin.example.test",
    MONGODB_TEST_URI: "",
  }
  for (const header of [undefined, ""]) {
    const env = { ...production, AUTH_TRUSTED_IP_HEADER: header }
    assert.equal(
      readAuthConfig(env, { ...options, usage: "setup-issuer" }).rateLimit
        .trustedIpHeader || undefined,
      undefined
    )
    assert.throws(() => readAuthConfig(env, options), AuthConfigurationError)
  }
  for (const invalid of [
    { ADMIN_URL: "http://admin.example.test" },
    { AUTH_SECRET: "short" },
    { AUTH_TRUSTED_IP_HEADER: "invalid header" },
  ]) {
    assert.throws(
      () =>
        readAuthConfig(
          { ...production, ...invalid },
          { ...options, usage: "setup-issuer" }
        ),
      AuthConfigurationError
    )
  }
})
