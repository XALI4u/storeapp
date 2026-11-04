import "server-only"
import type { Db, CreateIndexesOptions, IndexSpecification } from "mongodb"

// Better Auth 1.7.16 emits these optional unique identity fields on `user`.
// Driver boundary keeps both explicit initialization and lazy adapter DDL aligned.
export const OPTIONAL_IDENTIFIERS = ["username", "phoneNumber"] as const
function isPartialIdentityIndex(
  index: {
    unique?: boolean
    partialFilterExpression?: Record<string, unknown>
  },
  field: string
) {
  return (
    index.unique === true &&
    JSON.stringify(index.partialFilterExpression) ===
      JSON.stringify({ [field]: { $type: "string" } })
  )
}
function identityOptions(
  name: string,
  keys: IndexSpecification,
  options?: CreateIndexesOptions
) {
  if (
    name !== "user" ||
    !options?.unique ||
    typeof keys !== "object" ||
    Array.isArray(keys)
  )
    return options
  const fields = Object.keys(keys)
  if (
    fields.length !== 1 ||
    !OPTIONAL_IDENTIFIERS.includes(
      fields[0] as (typeof OPTIONAL_IDENTIFIERS)[number]
    )
  )
    return options
  return {
    ...options,
    name: `identity_${fields[0]}_unique`,
    partialFilterExpression: { [fields[0]!]: { $type: "string" } },
  }
}

export function identityDatabase(db: Db): Db {
  return new Proxy(db, {
    get(target, property) {
      if (property === "collection")
        return (name: string) => {
          const collection = target.collection(name)
          return new Proxy(collection, {
            get(target, property) {
              if (property === "createIndex")
                return async (
                  keys: IndexSpecification,
                  options?: CreateIndexesOptions
                ) => {
                  const resolved = identityOptions(name, keys, options)
                  if (resolved !== options) {
                    const field = Object.keys(keys)[0]!
                    const indexes = await target
                      .listIndexes()
                      .toArray()
                      .catch((error: unknown) => {
                        if (
                          error instanceof Error &&
                          "code" in error &&
                          error.code === 26
                        )
                          return []
                        throw error
                      })
                    const existing = indexes.find(
                      (index) =>
                        Object.keys(index.key).length === 1 &&
                        index.key[field] === 1 &&
                        isPartialIdentityIndex(index, field)
                    )
                    if (existing) return existing.name!
                  }
                  return target.createIndex(keys, resolved)
                }
              const value = Reflect.get(target, property, target)
              return typeof value === "function" ? value.bind(target) : value
            },
          })
        }
      const value = Reflect.get(target, property, target)
      return typeof value === "function" ? value.bind(target) : value
    },
  })
}

/** Explicit maintenance only. Never rewrites accounts or removes unique protection. */
export async function migrateIdentityIndexes(db: Db) {
  const users = db.collection("user")
  for (const field of OPTIONAL_IDENTIFIERS) {
    // Missing/null are valid. Reject malformed or noncanonical identities without logging PII.
    const invalid = await users.findOne(
      {
        [field]: { $exists: true },
        $expr: {
          $cond: [
            { $eq: [{ $type: `$${field}` }, "string"] },
            {
              $or: [
                { $eq: [`$${field}`, ""] },
                ...(field === "username"
                  ? [{ $ne: [`$${field}`, { $toLower: `$${field}` }] }]
                  : []),
              ],
            },
            { $ne: [{ $type: `$${field}` }, "null"] },
          ],
        },
      },
      { projection: { _id: 1 } }
    )
    if (invalid) throw new Error(`IDENTITY_MIGRATION_INVALID_${field}`)
    const duplicate = await users
      .aggregate([
        { $match: { [field]: { $type: "string" } } },
        { $group: { _id: `$${field}`, count: { $sum: 1 } } },
        { $match: { count: { $gt: 1 } } },
        { $limit: 1 },
      ])
      .hasNext()
    if (duplicate) throw new Error(`IDENTITY_MIGRATION_DUPLICATE_${field}`)
  }
  const indexes = await users.listIndexes().toArray()
  for (const field of OPTIONAL_IDENTIFIERS) {
    const existing = indexes.filter(
      (index) => Object.keys(index.key).length === 1 && index.key[field] === 1
    )
    const incompatible = existing.filter(
      (index) => !isPartialIdentityIndex(index, field)
    )
    if (!incompatible.length) continue
    // Build a differently named guard first. A failed build leaves the original intact.
    const guard = `identity_${field}_unique`
    await users.createIndex(
      { [field]: 1 },
      {
        name: guard,
        unique: true,
        partialFilterExpression: { [field]: { $type: "string" } },
      }
    )
    for (const index of incompatible) await users.dropIndex(index.name!)
  }
}
