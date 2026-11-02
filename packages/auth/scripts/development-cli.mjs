import fs from "node:fs/promises"
import { parseEnv } from "node:util"
import { getDatabase } from "@workspace/database/server"
import { initializeAuthDatabase } from "../src/initialize.ts"
import { createSetupService } from "../src/setup/service.ts"
import { readSetupPolicy } from "../src/setup/policy.ts"
import { SETUP_PATH } from "../src/paths.ts"
import { resetDevelopmentDatabase } from "./reset-development.mjs"
import {
  readDevelopmentConfig,
  parseCommand,
  changeAdminAccess,
} from "./admin-access.mjs"

let client
try {
  const command = parseCommand(process.argv.slice(2))
  const env = {
    ...parseEnv(
      await fs.readFile(
        new URL("../../../apps/admin/.env.local", import.meta.url),
        "utf8"
      )
    ),
    ...process.env,
  }
  const config = readDevelopmentConfig(env)
  const database = getDatabase(config.database)
  client = database.client
  if (command.action !== "reset") await initializeAuthDatabase(config)
  if (["setup", "reset"].includes(command.action)) {
    const raw =
      command.action === "reset"
        ? await resetDevelopmentDatabase(env)
        : await createSetupService(config, readSetupPolicy(env), {
            supportedLocales: [],
          }).issue()
    const directory = new URL("../../../.local/", import.meta.url)
    await fs.mkdir(directory, { recursive: true })
    await fs.writeFile(
      new URL("storeapp-setup.md", directory),
      `# إعداد المتجر\n\n[فتح الإعداد](${config.origin}${SETUP_PATH}#token=${raw})\n`,
      { mode: 0o600 }
    )
    console.log("Private setup link: .local/storeapp-setup.md")
  } else {
    const count = await changeAdminAccess(
      database.db,
      command.action,
      command.email
    )
    console.log(
      `Administration access ${command.action === "grant" ? "granted" : "revoked"}: ${command.email ? "selected account" : "ALL accounts"} (${count}). Reload using the same session.`
    )
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await client?.close()
}
