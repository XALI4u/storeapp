import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
import { syncThemes } from "./themes.mjs"

await syncThemes()
const require = createRequire(
  new URL("../apps/admin/package.json", import.meta.url)
)
// Native TypeScript tooling has the same Node 22.18+ requirement as setup:issue.
const {
  registeredThemes,
  getRegisteredTheme,
  themeId,
  checkRegisteredThemeForSite,
} = await import(
  pathToFileURL(require.resolve("@workspace/themes/catalog")).href
)
const { themeSiteRequirements } = await import(
  pathToFileURL(require.resolve("@workspace/themes/site")).href
)
const [id, ...extra] = process.argv.slice(2)
if (extra.length) throw new Error("Usage: pnpm themes:check [theme-id]")
const entries = id ? [getRegisteredTheme(id)] : registeredThemes
let incompatible = false
for (const entry of entries) {
  const issues = checkRegisteredThemeForSite(
    entry,
    themeSiteRequirements,
    entry.defaultSettings
  )
  if (issues.length) incompatible = true
  console.log(
    `${themeId(entry)}: ${issues.length ? issues.map((issue) => `${issue.code} (${issue.path})`).join(", ") : "compatible with the site"}`
  )
}
console.log(
  `Validated ${entries.length} definitions with declared defaults. Stored settings are checked on activation; renderers are checked by typechecking and loading.`
)
// A catalog may intentionally contain inactive themes incompatible with this site.
// An explicitly selected authoring target must pass before the command succeeds.
if (id && incompatible) process.exitCode = 1
