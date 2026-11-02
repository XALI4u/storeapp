import { getDatabase } from "@workspace/database/server"
import { initializeAuthDatabase } from "../src/initialize.ts"
import { createSetupService } from "../src/setup/service.ts"
import { readSetupPolicy } from "../src/setup/policy.ts"
import { readDevelopmentConfig } from "./admin-access.mjs"

/** Explicit destructive developer command, never exposed through the application. */
export async function resetDevelopmentDatabase(env) {
  const config = readDevelopmentConfig(env)
  const policy = readSetupPolicy(env)
  // MongoDB reserves these database names for server metadata and configuration.
  // https://www.mongodb.com/docs/manual/reference/limits/#database-names
  if (["admin", "local", "config"].includes(config.database.name.toLowerCase()))
    throw new Error("Refusing to reset a MongoDB system database")
  const { db } = getDatabase(config.database)
  const topology = await db.admin().command({ hello: 1 })
  if (!topology.setName && topology.msg !== "isdbgrid")
    throw new Error("DATABASE_TRANSACTIONS_REQUIRED")

  await db.dropDatabase()
  await initializeAuthDatabase(config)
  return createSetupService(config, policy, { supportedLocales: [] }).issue()
}
