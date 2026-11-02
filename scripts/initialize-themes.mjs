import fs from "node:fs/promises"
import path from "node:path"
import { parseEnv } from "node:util"
import { fileURLToPath } from "node:url"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
const database = createRequire(
  new URL("../packages/database/package.json", import.meta.url)
)
const { validateDatabaseConfig } = await import(
  pathToFileURL(database.resolve("@workspace/database/config")).href
)
const { getDatabase } = await import(
  pathToFileURL(database.resolve("@workspace/database/server")).href
)
const {
  initializePresentation,
  requestPresentationRevalidation,
  acknowledgePresentation,
} = await import(
  pathToFileURL(database.resolve("@workspace/database/store")).href
)
const themes = createRequire(
  new URL("../apps/admin/package.json", import.meta.url)
)
const { getInitialPresentation } = await import(
  pathToFileURL(themes.resolve("@workspace/themes/catalog")).href
)
const { requestThemeRevalidation, readRevalidationTarget } = await import(
  pathToFileURL(themes.resolve("@workspace/themes/revalidation")).href
)
const root = fileURLToPath(new URL("../", import.meta.url))
const args = process.argv.slice(2)
let env
if (!args.length) {
  env = {
    ...parseEnv(
      await fs.readFile(path.join(root, "apps/admin/.env.local"), "utf8")
    ),
    ...process.env,
  }
} else {
  if (args.length !== 2 || args[0] !== "--env-file")
    throw new Error("Usage: pnpm theme:init [--env-file .local/production.env]")
  const privateRoot = path.join(root, ".local")
  const file = path.resolve(root, args[1])
  const relative = path.relative(privateRoot, file)
  if (
    !relative ||
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  )
    throw new Error("Production environment file must be inside .local/")
  env = parseEnv(await fs.readFile(file, "utf8"))
  if (env.NODE_ENV && env.NODE_ENV !== "production")
    throw new Error("Expected a production environment file")
  env.NODE_ENV = "production"
}
const { client, db } = getDatabase(
  validateDatabaseConfig({
    uri: env.MONGODB_URI ?? "",
    name: env.MONGODB_DATABASE ?? "",
  })
)
try {
  await initializePresentation(db, getInitialPresentation())
  console.log(
    "Theme presentation initialized; existing selection/settings preserved."
  )
  const revision = await requestPresentationRevalidation(db)
  try {
    await requestThemeRevalidation(readRevalidationTarget(env))
    await acknowledgePresentation(db, revision)
    console.log("Storefront cache revalidated.")
  } catch {
    console.error(
      "Initialization saved; storefront cache refresh is pending. Retry from admin /themes after checking integration settings."
    )
    process.exitCode = 1
  }
} finally {
  await client.close()
}
