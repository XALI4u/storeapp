import { readFileSync } from "node:fs"
import { parseEnv } from "node:util"

const root = new URL("../", import.meta.url)
const jobs = [
  "TRIGGER_PROJECT_REF",
  "COMMERCE_JOB_MAX_SECONDS",
  "COMMERCE_HOLD_BATCH_SIZE",
  "COMMERCE_PAYMENT_BATCH_SIZE",
  "COMMERCE_PAYMENT_LOOKBACK_MINUTES",
  "COMMERCE_PAYMENT_TIMEOUT_MS",
  "COMMERCE_SHIPMENT_BATCH_SIZE",
  "CHECKOUT_STOCK_HOLD_MINUTES",
  "SHIPPING_VAULT_KEYS",
  "SHIPPING_VAULT_ACTIVE_KEY",
  "PAYMENT_JOBS_PRIVATE_KEY",
  "STOREFRONT_URL",
]

function fields(scope) {
  switch (scope) {
    case "admin":
    case "storefront": {
      const config = new URL(`apps/${scope}/turbo.json`, root)
      return JSON.parse(readFileSync(config, "utf8")).tasks.build.env
    }
    case "jobs":
      return [...jobs, ...fields("admin").filter((key) => key.startsWith("MONGODB_"))]
    case "tests":
      return ["MONGODB_TEST_URI"]
    default:
      throw new Error("Unknown local environment scope")
  }
}

export function selectEnvironment(scope, values) {
  return Object.fromEntries(fields(scope).flatMap((key) =>
    values[key] === undefined ? [] : [[key, values[key]]]
  ))
}

export function readLocalEnvironment(scope) {
  // Hosted deployments receive configuration from their runtime.
  if (process.env.VERCEL === "1" || process.env.CI) return {}
  let contents
  try {
    contents = readFileSync(new URL(".env.local", root), "utf8")
  } catch (error) {
    if (error.code === "ENOENT") return {}
    throw error
  }
  return selectEnvironment(scope, parseEnv(contents))
}

export function loadLocalEnvironment(scope) {
  for (const [key, value] of Object.entries(readLocalEnvironment(scope))) {
    process.env[key] ??= value
  }
}
