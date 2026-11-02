import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
import { syncThemes } from "./themes.mjs"
import { THEME_CONTRACT_API_VERSION } from "../packages/theme-contract/src/compatibility.mjs"

await syncThemes()
const require = createRequire(
  new URL("../apps/admin/package.json", import.meta.url)
)
// Native TypeScript tooling has the same Node 22.18+ requirement as setup:issue.
const { themeCatalog } = await import(
  pathToFileURL(require.resolve("@workspace/themes/catalog")).href
)
console.log(
  `Validated ${themeCatalog.length} themes against contract API ${THEME_CONTRACT_API_VERSION}.`
)
