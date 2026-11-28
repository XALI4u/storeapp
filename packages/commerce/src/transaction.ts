import "server-only"
import type { ClientSession, MongoClient } from "mongodb"

export function inTransaction<T>(
  client: MongoClient,
  existing: ClientSession | undefined,
  run: (session: ClientSession) => Promise<T>
): Promise<T> {
  if (existing) {
    if (!existing.inTransaction())
      throw new Error("ACTIVE_TRANSACTION_REQUIRED")
    return run(existing)
  }
  return client.withSession((session) =>
    session.withTransaction(() => run(session), { readPreference: "primary" })
  )
}
