import { readAuthConfig } from "../src/config.ts"
import { ADMIN_SESSION_AUDIENCE } from "../src/paths.ts"
import { ADMIN_ACCESS, ACCESS_GRANTS_COLLECTION } from "../src/access.ts"

export function readDevelopmentConfig(env) {
  if (env.NODE_ENV === "production")
    throw new Error("Development tooling cannot run in production")
  const config = readAuthConfig(env, {
    originKey: "ADMIN_URL",
    cookiePrefix: ADMIN_SESSION_AUDIENCE,
  })
  const uri = new URL(config.database.uri)
  const loopback = (host) => ["localhost", "127.0.0.1", "[::1]"].includes(host)
  if (
    uri.protocol !== "mongodb:" ||
    !loopback(uri.hostname) ||
    !loopback(new URL(config.origin).hostname)
  )
    throw new Error(
      "Development tooling requires a loopback database and administration origin"
    )
  return config
}

export function parseCommand(args) {
  const [action, flag, email] = args
  if (
    !["setup", "reset", "grant", "revoke"].includes(action) ||
    (args.length !== 1 &&
      !(
        ["grant", "revoke"].includes(action) &&
        args.length === 3 &&
        flag === "--email" &&
        email?.trim()
      ))
  )
    throw new Error(
      "Use setup/reset, grant/revoke --email <email>, or grant/revoke without arguments for ALL accounts"
    )
  return { action, email: email?.trim().toLowerCase() }
}

/** Operator-only development command. Never creates identities or changes bans. */
export async function changeAdminAccess(db, action, email) {
  if (!["grant", "revoke"].includes(action))
    throw new Error("Invalid access action")
  if (email !== undefined && (typeof email !== "string" || !email.trim()))
    throw new Error("An email must be nonempty when provided")
  const grants = db.collection(ACCESS_GRANTS_COLLECTION)
  const users = db.collection("user")
  let user
  if (email !== undefined) {
    user = await users.findOne(
      { email: email.trim().toLowerCase() },
      { projection: { _id: 1 } }
    )
    if (!user) throw new Error("No account matches the selected email")
  }
  if (action === "revoke") {
    const result = await grants.updateMany(
      user ? { userId: user._id.toString() } : {},
      { $pull: { capabilities: ADMIN_ACCESS } }
    )
    return result.modifiedCount
  }
  let count = 0
  for await (const account of users.find(user ? { _id: user._id } : {}, {
    projection: { _id: 1 },
  })) {
    await grants.updateOne(
      { userId: account._id.toString() },
      {
        $addToSet: { capabilities: ADMIN_ACCESS },
        $setOnInsert: { disabled: false },
      },
      { upsert: true }
    )
    count++
  }
  return count
}
