import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import test from "node:test"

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
  for (const app of ["admin", "storefront"]) {
    const example = await readFile(`apps/${app}/.env.example`, "utf8")
    // Include optional driver settings, but not the operator's test-only DB URI.
    const keys = [...example.matchAll(/^(?:# )?([A-Z][A-Z0-9_]+)=/gm)]
      .map((match) => match[1])
      .filter((key) => key !== "MONGODB_TEST_URI")
    const env = Object.fromEntries(keys.map((key) => [key, "test-build-value"]))
    const task = plan(app, env)
    const configured = task.environmentVariables.configured.map(
      (value) => value.split("=")[0]
    )
    for (const key of keys)
      assert.ok(configured.includes(key), `${app} build filters out ${key}`)
    const foreign =
      app === "storefront" ? "R2_SECRET_ACCESS_KEY" : "STOREFRONT_INDEXING"
    assert.ok(
      !plan(app, {
        ...env,
        [foreign]: "other-app-value",
      }).environmentVariables.configured.some((value) =>
        value.startsWith(`${foreign}=`)
      ),
      `${app} inherited unrelated application settings`
    )
  }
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
