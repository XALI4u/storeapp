import "server-only"

import { getSchema } from "better-auth/db"
import { connectDatabase } from "@workspace/database/server"
import type { AuthConfig } from "./config.ts"
import { createAdminAuth } from "./server.ts"
import { RATE_LIMIT_COLLECTION } from "./rate-limit.ts"
import { identityDatabase, migrateIdentityIndexes } from "./identity-indexes.ts"

/** Explicit deployment operation: never called from rendering or module import. */
export async function initializeAuthDatabase(
  config: AuthConfig,
  options: { preserveExistingIndexes?: boolean } = {}
) {
  const db = identityDatabase((await connectDatabase(config.database)).db)
  const topology = await db.admin().command({ hello: 1 })
  if (!topology.setName && topology.msg !== "isdbgrid")
    throw new Error("DATABASE_TRANSACTIONS_REQUIRED")

  // getSchema is Better Auth's public export; preserve the adapter's index names.
  const { auth } = createAdminAuth(config)
  const schema = getSchema(auth.options)
  for (const [name, table] of Object.entries(schema)) {
    if (table.disableMigrations) continue
    try {
      await db.createCollection(name)
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== 48)
        throw error
    }
    // Online deployment only adds guards; legacy index replacement stays explicit maintenance.
    if (name === "user" && !options.preserveExistingIndexes)
      await migrateIdentityIndexes(db)
    // getSchema 1.7.16 keeps field-level index/unique metadata in fields,
    // separate from table.indexes. MongoDB generates these single-field names.
    for (const [field, attributes] of Object.entries(table.fields)) {
      if (!attributes.unique && !attributes.index) continue
      const covered = table.indexes?.some(
        (index) =>
          index.columns.length === 1 &&
          index.columns[0] === field &&
          (!attributes.unique || index.unique)
      )
      if (!covered)
        await db
          .collection(name)
          .createIndex(
            { [field === "id" ? "_id" : field]: 1 },
            { unique: attributes.unique ?? false }
          )
    }
    for (const index of table.indexes ?? []) {
      await db
        .collection(name)
        .createIndex(
          Object.fromEntries(
            index.columns.map((field) => [field === "id" ? "_id" : field, 1])
          ),
          { name: index.name, unique: index.unique ?? false }
        )
    }
  }
  // The primary _id index already gives each account/IP bucket its unique key.
  await db
    .collection(RATE_LIMIT_COLLECTION)
    .createIndex({ resetAt: 1 }, { expireAfterSeconds: 0 })
}
