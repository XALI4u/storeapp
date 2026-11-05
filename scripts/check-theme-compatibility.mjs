import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
import { syncThemes } from "./themes.mjs"
import { SUPPORTED_THEME_CONTRACTS } from "../packages/theme-contract/src/compatibility.mjs"

await syncThemes()
const require = createRequire(
  new URL("../apps/admin/package.json", import.meta.url)
)
// Native TypeScript tooling has the same Node 22.18+ requirement as setup:issue.
const { registeredThemes } = await import(
  pathToFileURL(require.resolve("@workspace/themes/catalog")).href
)
console.log(
  `Validated ${registeredThemes.length} theme definitions against contract APIs ${Object.values(SUPPORTED_THEME_CONTRACTS).join(", ")}. Renderer checks are part of typechecking and loading.`
)
