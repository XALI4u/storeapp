import assert from "node:assert/strict"
import test from "node:test"

import {
  DatabaseConfigurationError,
  validateDatabaseConfig,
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
