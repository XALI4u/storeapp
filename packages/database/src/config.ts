import type { MongoClientOptions } from "mongodb"

// MongoDB database names must be shorter than 64 bytes, independent of Unicode.
// https://www.mongodb.com/docs/manual/reference/limits/#naming-restrictions
const MAX_DATABASE_NAME_BYTES = 63

const optionNames = {
  maxPoolSize: "MONGODB_MAX_POOL_SIZE",
  minPoolSize: "MONGODB_MIN_POOL_SIZE",
  maxConnecting: "MONGODB_MAX_CONNECTING",
  maxIdleTimeMS: "MONGODB_MAX_IDLE_TIME_MS",
  waitQueueTimeoutMS: "MONGODB_WAIT_QUEUE_TIMEOUT_MS",
  serverSelectionTimeoutMS: "MONGODB_SERVER_SELECTION_TIMEOUT_MS",
  connectTimeoutMS: "MONGODB_CONNECT_TIMEOUT_MS",
  socketTimeoutMS: "MONGODB_SOCKET_TIMEOUT_MS",
} as const

export type DatabaseConfig = {
  uri: string
  name: string
  options?: Pick<MongoClientOptions, keyof typeof optionNames>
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
  const options: NonNullable<DatabaseConfig["options"]> = {}
  for (const [option, key] of Object.entries(optionNames)) {
    if (env[key] === undefined) continue
    if (!/^\d+$/.test(env[key]!)) throw new DatabaseConfigurationError(key)
    options[option as keyof typeof optionNames] = Number(env[key])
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

  if (
    config.options !== undefined &&
    (!config.options ||
      typeof config.options !== "object" ||
      Array.isArray(config.options))
  )
    throw new DatabaseConfigurationError("options")
  for (const [name, value] of Object.entries(config.options ?? {})) {
    if (!Object.hasOwn(optionNames, name))
      throw new DatabaseConfigurationError("options")
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new DatabaseConfigurationError(name)
    }
  }
  // The driver permits zero for the other budgets, but not maxConnecting.
  if (config.options?.maxConnecting === 0)
    throw new DatabaseConfigurationError("maxConnecting")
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
