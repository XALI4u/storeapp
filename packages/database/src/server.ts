import "server-only"

import { MongoClient, type Db } from "mongodb"
import {
  DatabaseConfigurationError,
  validateDatabaseConfig,
  type DatabaseConfig,
} from "./config.ts"

// A process-local registry survives development hot reload, not a distributed pool.
const registryKey = Symbol.for("@workspace/database/clients")
const runtime = globalThis as typeof globalThis & {
  [registryKey]?: Map<string, MongoClient>
}

/** Construction is lazy: the driver connects on the first database operation. */
export function getDatabase(config: DatabaseConfig): {
  client: MongoClient
  db: Db
} {
  const validated = validateDatabaseConfig(config)
  const options = Object.fromEntries(
    Object.entries(validated.options ?? {}).sort(([left], [right]) =>
      left.localeCompare(right)
    )
  )
  const key = JSON.stringify([validated.uri, options])
  const clients = (runtime[registryKey] ??= new Map())
  let client = clients.get(key)
  if (!client) {
    try {
      client = new MongoClient(validated.uri, options)
    } catch {
      throw new DatabaseConfigurationError("uri/options")
    }
    clients.set(key, client)
  }
  return { client, db: client.db(validated.name) }
}
