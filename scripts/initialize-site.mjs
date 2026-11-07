import { writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  legacySite,
  validateSiteDefinition,
} from "../packages/theme-contract/src/routing/index.ts"
import {
  storefrontPaths as routes,
  privatePages,
} from "../packages/themes/src/storefront-policy.ts"

export async function initializeSite(
  workspace,
  definition = legacySite(routes, privatePages)
) {
  const site = validateSiteDefinition(definition)
  const destination = path.join(workspace, "themes/site.ts")
  await writeFile(
    destination,
    `import { defineSite } from "@workspace/theme-contract/routing"\n\nexport const site = defineSite(${JSON.stringify(site, null, 2)} as const)\n`,
    { flag: "wx" }
  )
  return destination
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  initializeSite(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
  )
    .then((file) =>
      console.log(
        `Created ${file}. Edit routes here, then run pnpm themes:sync.`
      )
    )
    .catch((error) => {
      console.error(
        error.code === "EEXIST"
          ? "themes/site.ts already exists; no files changed."
          : error.message
      )
      process.exitCode = 1
    })
}
