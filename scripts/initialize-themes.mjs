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
const { DEFAULT_THEME_ID, themeCatalog } = await import(
  pathToFileURL(themes.resolve("@workspace/themes/catalog")).href
)
const { requestThemeRevalidation, readRevalidationTarget } = await import(
  pathToFileURL(themes.resolve("@workspace/themes/revalidation")).href
)
const { client, db } = getDatabase(
  validateDatabaseConfig({
    uri: process.env.MONGODB_URI ?? "",
    name: process.env.MONGODB_DATABASE ?? "",
  })
)
try {
  await initializePresentation(db, {
    activeTheme: DEFAULT_THEME_ID,
    settings: Object.fromEntries(
      themeCatalog.map(({ manifest, defaultSettings }) => [
        manifest.id,
        defaultSettings,
      ])
    ),
  })
  console.log(
    "Theme presentation initialized; existing selection/settings preserved."
  )
  const revision = await requestPresentationRevalidation(db)
  try {
    await requestThemeRevalidation(readRevalidationTarget(process.env))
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
