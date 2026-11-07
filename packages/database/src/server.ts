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
  // Core identity, permissions and transactions require authoritative reads.
  const options = {
    ...Object.fromEntries(
      Object.entries(validated.options ?? {}).sort(([left], [right]) =>
        left.localeCompare(right)
      )
    ),
    readPreference: "primary" as const,
  }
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

/** Explicit connect recovers a topology closed by an earlier failed auto-connect.
 * Driver 7.8.0 shares concurrent connect calls and clears failed connection locks.
 * Keep the same client so existing services/adapters continue using its pool.
 */
export async function connectDatabase(config: DatabaseConfig) {
  const database = getDatabase(config)
  await database.client.connect()
  return database
}
