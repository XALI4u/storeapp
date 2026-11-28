import { spawn } from "node:child_process"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { readLocalEnvironment } from "./environment.mjs"

const root = new URL("../", import.meta.url)
const jobs = new URL("packages/commerce-jobs/", root)

const env = {
  ...readLocalEnvironment("jobs"),
  ...process.env,
  // Keep the temporary CLI installation on the workspace drive on Windows.
  ...(process.platform === "win32" && !process.env.pnpm_config_cache_dir
    ? { pnpm_config_cache_dir: fileURLToPath(new URL("node_modules/.cache/pnpm/", root)) }
    : {}),
  COMMERCE_JOBS_ENVIRONMENT: "sandbox",
}

// The CLI can probe Node's browser-storage globals while building the worker.
const disableWebStorage = "--no-experimental-webstorage"
if (process.allowedNodeEnvironmentFlags.has(disableWebStorage)) {
  env.NODE_OPTIONS = [env.NODE_OPTIONS, disableWebStorage]
    .filter(Boolean)
    .join(" ")
}

for (const key of [
  "TRIGGER_PROJECT_REF",
  "COMMERCE_JOB_MAX_SECONDS",
  "MONGODB_URI",
  "MONGODB_DATABASE",
]) {
  if (!env[key]?.trim()) {
    console.error(`Set ${key} in the root .env.local to start Trigger.dev.`)
    process.exit(1)
  }
}

const { dependencies } = JSON.parse(
  readFileSync(new URL("package.json", jobs), "utf8")
)
const version = dependencies["@trigger.dev/sdk"]
if (!/^\d+\.\d+\.\d+$/.test(version))
  throw new Error("Expected a pinned Trigger.dev SDK version")
const args = [
  "dlx",
  "--allow-build=esbuild",
  "--allow-build=@depot/cli",
  `trigger.dev@${version}`,
  "dev",
]
const options = { cwd: fileURLToPath(jobs), env, stdio: "inherit" }

// pnpm is commonly a .cmd shim on Windows. All arguments here are fixed or validated above.
const child =
  process.platform === "win32"
    ? spawn(`pnpm ${args.join(" ")}`, { ...options, shell: true })
    : spawn("pnpm", args, options)
child.once("error", (error) => {
  console.error(error.message)
  process.exitCode = 1
})
child.once("exit", (code, signal) => {
  process.exitCode = code ?? (signal === "SIGINT" ? 130 : 1)
})
