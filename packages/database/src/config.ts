import type { MongoClientOptions } from "mongodb"

// MongoDB database names must be shorter than 64 bytes, independent of Unicode.
// https://www.mongodb.com/docs/manual/reference/limits/#naming-restrictions
const MAX_DATABASE_NAME_BYTES = 63

export type DatabaseConfig = {
  uri: string
  name: string
  options?: Pick<
    MongoClientOptions,
    | "maxPoolSize"
    | "minPoolSize"
    | "maxIdleTimeMS"
    | "waitQueueTimeoutMS"
    | "serverSelectionTimeoutMS"
  >
}

export class DatabaseConfigurationError extends Error {
  constructor(field: string) {
    super(`Invalid database configuration: ${field}`)
    this.name = "DatabaseConfigurationError"
  }
}

/** Environment ownership stays with the caller; omitted options use driver defaults. */
export function readDatabaseConfig(
  env: Readonly<Record<string, string | undefined>>
): DatabaseConfig {
  const names = {
    maxPoolSize: "MONGODB_MAX_POOL_SIZE",
    minPoolSize: "MONGODB_MIN_POOL_SIZE",
    maxIdleTimeMS: "MONGODB_MAX_IDLE_TIME_MS",
    waitQueueTimeoutMS: "MONGODB_WAIT_QUEUE_TIMEOUT_MS",
    serverSelectionTimeoutMS: "MONGODB_SERVER_SELECTION_TIMEOUT_MS",
  } as const
  const options: NonNullable<DatabaseConfig["options"]> = {}
  for (const [option, key] of Object.entries(names)) {
    if (env[key] === undefined) continue
    if (!/^\d+$/.test(env[key]!)) throw new DatabaseConfigurationError(key)
    options[option as keyof typeof names] = Number(env[key])
  }
  return validateDatabaseConfig({
    uri: env.MONGODB_URI!,
    name: env.MONGODB_DATABASE!,
    options,
  })
}

/** The caller owns environment loading; credentials never appear in errors. */
export function validateDatabaseConfig(config: DatabaseConfig): DatabaseConfig {
  if (
    typeof config.uri !== "string" ||
    !/^mongodb(?:\+srv)?:\/\/\S+$/.test(config.uri)
  ) {
    throw new DatabaseConfigurationError("uri")
  }
  if (
    typeof config.name !== "string" ||
    config.name.length === 0 ||
    Buffer.byteLength(config.name, "utf8") > MAX_DATABASE_NAME_BYTES ||
    config.name !== config.name.trim() ||
    /[/\\. "$*<>:|?\0]/.test(config.name)
  ) {
    throw new DatabaseConfigurationError("name")
  }

  for (const [name, value] of Object.entries(config.options ?? {})) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new DatabaseConfigurationError(name)
    }
  }
  const { minPoolSize, maxPoolSize } = config.options ?? {}
  // MongoDB defines maxPoolSize=0 as unlimited.
  if (
    minPoolSize !== undefined &&
    maxPoolSize !== undefined &&
    maxPoolSize !== 0 &&
    minPoolSize > maxPoolSize
  ) {
    throw new DatabaseConfigurationError("minPoolSize/maxPoolSize")
  }

  return {
    uri: config.uri,
    name: config.name,
    options: config.options ? { ...config.options } : undefined,
  }
}
