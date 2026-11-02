import fs from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { parseEnv } from "node:util"
import { randomUUID } from "node:crypto"
import { readAuthConfig } from "../src/config.ts"
import { readSetupPolicy } from "../src/setup/policy.ts"
import { createSetupService, SetupError } from "../src/setup/service.ts"
import { initializeAuthDatabase } from "../src/initialize.ts"
import { getDatabase } from "@workspace/database/server"
import { ADMIN_SESSION_AUDIENCE, SETUP_PATH } from "../src/paths.ts"

const root = fileURLToPath(new URL("../../../", import.meta.url))

/** Operator command only. No HTTP endpoint, build hook or ambient environment. */
export async function issueProductionSetup(envFile, workspace = root) {
  if (typeof envFile !== "string" || !envFile)
    throw new Error("Pass --env-file .local/production.env")
  const privateRoot = path.resolve(workspace, ".local")
  const input = path.resolve(workspace, envFile)
  const relative = path.relative(privateRoot, input)
  if (
    !relative ||
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  )
    throw new Error(
      "Production environment file must be inside .local/; development app files are never loaded"
    )
  const env = parseEnv(await fs.readFile(input, "utf8"))
  if (env.NODE_ENV && env.NODE_ENV !== "production")
    throw new Error(
      "Production environment file must not select development or preview"
    )
  const config = readAuthConfig(
    { ...env, NODE_ENV: "production" },
    {
      originKey: "ADMIN_URL",
      cookiePrefix: ADMIN_SESSION_AUDIENCE,
      usage: "setup-issuer",
    }
  )
  const policy = readSetupPolicy(env)
  const directory = path.join(privateRoot, "setup-links")
  await fs.mkdir(directory, { recursive: true, mode: 0o700 })
  const output = path.join(directory, `production-${randomUUID()}.md`)
  // Reserve a private writable destination before issuing the non-recoverable secret.
  const file = await fs.open(output, "wx", 0o600)
  let client
  let delivered = false
  try {
    client = getDatabase(config.database).client
    await client.connect()
    await initializeAuthDatabase(config)
    const token = await createSetupService(config, policy, {
      supportedLocales: [],
    }).issue()
    await file.writeFile(
      `# إعداد المتجر\n\n[فتح الإعداد](${config.origin}${SETUP_PATH}#token=${token})\n`,
      "utf8"
    )
    await file.sync()
    delivered = true
    return { origin: config.origin, output }
  } finally {
    await file.close()
    if (!delivered) await fs.unlink(output)
    await client?.close()
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const [option, envFile, ...extra] = process.argv.slice(2)
    if (option !== "--env-file" || !envFile || extra.length)
      throw new Error(
        "Usage: pnpm setup:issue --env-file .local/production.env"
      )
    const result = await issueProductionSetup(envFile)
    console.log(`Setup authorization issued for ${result.origin}`)
    console.log(`Private link file: ${result.output}`)
  } catch (error) {
    if (error instanceof SetupError)
      console.error(
        error.code === "CLOSED"
          ? "Store setup is permanently complete; no link was issued."
          : error.code === "ACTIVE_LINK"
            ? "A valid setup link/session already exists. Use its private file or wait for its configured expiry; no new link was issued."
            : `Setup issuance refused: ${error.code}`
      )
    else if (
      error?.name === "AuthConfigurationError" ||
      error?.name === "DatabaseConfigurationError" ||
      error?.message?.startsWith("Invalid setup configuration:")
    )
      console.error(error.message)
    else
      console.error(
        "Unable to issue setup link. Check --env-file .local/production.env, production settings, database connectivity, permissions and replica set support. No credentials are printed."
      )
    process.exitCode = 1
  }
}
