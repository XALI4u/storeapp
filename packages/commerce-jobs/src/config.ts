import { AbortTaskRunError } from "@trigger.dev/sdk"
import { readDatabaseConfig } from "@workspace/database/config"
import { connectDatabase } from "@workspace/database/server"

export function positiveInteger(name: string) {
  const raw = process.env[name]
  const value = Number(raw)
  if (!raw || !/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(value))
    throw new AbortTaskRunError("INVALID_" + name)
  return value
}

export function sandboxDatabase(): ReturnType<typeof connectDatabase> {
  const config = readDatabaseConfig(process.env)
  if (
    process.env.COMMERCE_JOBS_ENVIRONMENT !== "sandbox" ||
    !/^mongodb:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/.test(
      config.uri
    ) ||
    ["admin", "local", "config"].includes(config.name)
  )
    throw new AbortTaskRunError("COMMERCE_JOBS_REQUIRE_LOCAL_SANDBOX")
  return connectDatabase(config)
}
