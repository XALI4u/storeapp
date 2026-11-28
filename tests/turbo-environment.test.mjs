import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import test from "node:test"
import { selectEnvironment } from "../scripts/environment.mjs"

const turbo = createRequire(import.meta.url).resolve("turbo/bin/turbo")
function plan(app, env, taskName = "build") {
  const result = JSON.parse(
    execFileSync(
      process.execPath,
      [
        turbo,
        "run",
        "build",
        `--filter=${app}`,
        "--env-mode=strict",
        "--dry=json",
      ],
      {
        env: { ...process.env, ...env },
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }
    )
  )
  return result.tasks.find((task) => task.taskId === `${app}#${taskName}`)
}

test("application build environments cover operator settings under Turbo strict mode", async () => {
  const example = await readFile(".env.example", "utf8")
  const fields = Object.fromEntries(
    [...example.matchAll(/^(?:# )?([A-Z][A-Z0-9_]+)=/gm)]
      .map((match) => [match[1], "test-build-value"])
  )
  const scopes = ["admin", "storefront", "jobs", "tests"]
  const declared = new Set(scopes.flatMap((scope) => Object.keys(selectEnvironment(scope, fields))))
  assert.deepEqual(declared, new Set(Object.keys(fields)))
  for (const app of ["admin", "storefront"]) {
    const env = selectEnvironment(app, fields)
    const task = plan(app, fields)
    const configured = task.environmentVariables.configured.map(
      (value) => value.split("=")[0]
    )
    assert.deepEqual(configured.filter((key) => Object.hasOwn(fields, key)).sort(), Object.keys(env).sort())
  }
})

test("local configuration keeps service identities, payment vault and test database in their owning scopes", () => {
  const fields = {
    MONGODB_URI: "local",
    PAYMENT_ADMIN_PRIVATE_KEY: "admin",
    PAYMENT_VAULT_KEYS: "storefront",
    PAYMENT_JOBS_PRIVATE_KEY: "jobs",
    MONGODB_TEST_URI: "tests",
  }
  assert.deepEqual(selectEnvironment("admin", fields), {
    MONGODB_URI: "local", PAYMENT_ADMIN_PRIVATE_KEY: "admin",
  })
  assert.deepEqual(selectEnvironment("storefront", fields), {
    MONGODB_URI: "local", PAYMENT_VAULT_KEYS: "storefront",
  })
  assert.deepEqual(selectEnvironment("jobs", fields), {
    MONGODB_URI: "local", PAYMENT_JOBS_PRIVATE_KEY: "jobs",
  })
  assert.deepEqual(selectEnvironment("tests", fields), { MONGODB_TEST_URI: "tests" })
})

test("changing indexing policy invalidates the storefront build cache", () => {
  assert.notEqual(
    plan("storefront", { STOREFRONT_INDEXING: "enabled" }).hash,
    plan("storefront", { STOREFRONT_INDEXING: "disabled" }).hash
  )
})

test("both Vercel builds depend on uncached initialization with a complete strict environment", () => {
  const env = {
    VERCEL: "1",
    VERCEL_ENV: "production",
    ADMIN_URL: "https://admin.example.test",
    AUTH_SECRET: "fixture",
    MONGODB_DATABASE: "fixture",
    DATABASE_INITIALIZATION_LEASE_MS: "30000",
  }
  for (const app of ["admin", "storefront"]) {
    assert.ok(plan(app, env).dependencies.includes(`${app}#db:initialize`))
    const initialization = plan(app, env, "db:initialize")
    assert.equal(initialization.resolvedTaskDefinition.cache, false)
    assert.ok(initialization.command.includes("--conditions=react-server"))
    const keys = initialization.environmentVariables.configured.map(
      (value) => value.split("=")[0]
    )
    for (const key of Object.keys(env))
      assert.ok(keys.includes(key), `${app} initialization filters out ${key}`)
  }
})
