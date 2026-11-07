import assert from "node:assert/strict"
import test from "node:test"

import {
  DatabaseConfigurationError,
  validateDatabaseConfig,
  readDatabaseConfig,
} from "../src/config.ts"

const fixture = {
  uri: "mongodb://fixture:secret@localhost:27017",
  name: "test_store",
}

test("missing or invalid configuration is rejected without exposing secrets", () => {
  for (const config of [
    { ...fixture, uri: "" },
    { ...fixture, uri: "https://fixture:secret@localhost" },
    { ...fixture, name: "" },
    { ...fixture, name: "invalid/name" },
    { ...fixture, name: " test_store" },
    { ...fixture, name: "س".repeat(32) },
    { ...fixture, options: { maxPoolSize: -1 } },
    { ...fixture, options: { serverSelectionTimeoutMS: NaN } },
    { ...fixture, options: { minPoolSize: 4, maxPoolSize: 2 } },
    { ...fixture, options: { maxConnecting: 0 } },
    { ...fixture, options: { timeoutMS: 100 } },
    { ...fixture, options: [] },
    { ...fixture, options: null },
  ]) {
    assert.throws(
      () => validateDatabaseConfig(config),
      (error) =>
        error instanceof DatabaseConfigurationError &&
        !error.message.includes("secret") &&
        !error.message.includes(fixture.uri)
    )
  }
})

test("deployment connection budgets are explicit and invalid values fail closed", () => {
  const env = {
    MONGODB_URI: fixture.uri,
    MONGODB_DATABASE: fixture.name,
    MONGODB_MAX_POOL_SIZE: "0",
    MONGODB_MIN_POOL_SIZE: "0",
    MONGODB_MAX_CONNECTING: "3",
    MONGODB_MAX_IDLE_TIME_MS: "5000",
    MONGODB_WAIT_QUEUE_TIMEOUT_MS: "1000",
    MONGODB_SERVER_SELECTION_TIMEOUT_MS: "2000",
    MONGODB_CONNECT_TIMEOUT_MS: "1500",
    MONGODB_SOCKET_TIMEOUT_MS: "0",
  }
  assert.deepEqual(readDatabaseConfig(env).options, {
    maxPoolSize: 0,
    minPoolSize: 0,
    maxConnecting: 3,
    maxIdleTimeMS: 5000,
    waitQueueTimeoutMS: 1000,
    serverSelectionTimeoutMS: 2000,
    connectTimeoutMS: 1500,
    socketTimeoutMS: 0,
  })
  for (const value of ["", "-1", "1.5", "Infinity", "9007199254740992"])
    assert.throws(
      () => readDatabaseConfig({ ...env, MONGODB_CONNECT_TIMEOUT_MS: value }),
      DatabaseConfigurationError
    )
  assert.throws(
    () => readDatabaseConfig({ ...env, MONGODB_MAX_CONNECTING: "0" }),
    DatabaseConfigurationError
  )
})

test("explicit driver options are preserved and cannot mutate validated config", () => {
  const options = {
    maxPoolSize: 4,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 250,
  }
  const config = validateDatabaseConfig({ ...fixture, options })
  options.maxPoolSize = 8
  assert.equal(config.options.maxPoolSize, 4)
  assert.equal(config.options.serverSelectionTimeoutMS, 250)
  assert.equal(config.uri, fixture.uri)
  assert.equal(validateDatabaseConfig(fixture).options, undefined)
})
