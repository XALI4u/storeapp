import { readAuthConfig } from "../src/config.ts"
import { initializeAuthDatabase } from "../src/initialize.ts"
import { getDatabase } from "@workspace/database/server"
import { ADMIN_SESSION_AUDIENCE } from "../src/paths.ts"
import { loadLocalEnvironment } from "../../../scripts/environment.mjs"

let config
try {
  loadLocalEnvironment("admin")
  config = readAuthConfig(process.env, {
    originKey: "ADMIN_URL",
    cookiePrefix: ADMIN_SESSION_AUDIENCE,
  })
  await initializeAuthDatabase(config)
  console.log("Authentication collections and indexes are ready.")
} catch (error) {
  console.error(
    error?.name === "AuthConfigurationError" ||
      error?.name === "DatabaseConfigurationError"
      ? error.message
      : "Authentication database initialization failed; check connectivity, permissions and replica set support."
  )
  process.exitCode = 1
} finally {
  if (config) await getDatabase(config.database).client.close()
}
