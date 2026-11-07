import { readFile, readdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import path from "node:path"
import { definition as classic } from "../packages/themes/src/classic/manifest.ts"
import { definition as studio } from "../packages/themes/src/studio/manifest.ts"

export const themeStarters = { classic, studio }
// Suggested discovery labels only; definitions may declare their own categories.
export const themeCategories = {
  multipurpose: { ar: "متعدد الاستخدامات", en: "Multipurpose" },
  digital: { ar: "رقمي", en: "Digital" },
  physical: { ar: "ملموس", en: "Physical" },
  services: { ar: "خدمات", en: "Services" },
  subscriptions: { ar: "اشتراكات", en: "Subscriptions" },
}
const root = fileURLToPath(new URL("../", import.meta.url))

export async function themeStarter(
  name,
  { starter = "classic", categories } = {}
) {
  if (!Object.hasOwn(themeStarters, starter))
    throw new Error(`Unknown starter: ${starter}`)
  const definition = structuredClone(themeStarters[starter])
  const selected =
    categories ?? definition.categories.map((category) => category.id)
  if (
    !Array.isArray(selected) ||
    !selected.length ||
    new Set(selected).size !== selected.length ||
    selected.some((category) => !Object.hasOwn(themeCategories, category))
  )
    throw new Error(
      "Choose distinct supported categories; see theme:create --help"
    )
  definition.id = name
  definition.categories = selected.map((id) => ({
    id,
    labelKey: `category-${id}`,
  }))
  for (const [locale, messages] of Object.entries(definition.messages)) {
    messages.name = name
    for (const id of selected)
      messages.strings[`category-${id}`] = themeCategories[id][locale]
  }
  definition.settings.fields["show-menu"] = {
    kind: "visibility",
    default: true,
    component: "customer-menu",
    labelKey: "menu",
  }
  definition.messages.ar.strings.menu = "إظهار قائمة الحساب"
  definition.messages.en.strings.menu = "Show account menu"
  definition.layouts.default.slots.menu.visibility = "show-menu"
  const files = {}
  const sourceRoot = path.join(root, "packages/themes/src", starter)
  async function copy(folder, prefix = "") {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const relative = `${prefix}${entry.name}`
      if (entry.isSymbolicLink())
        throw new Error("Starter symlinks are not supported")
      if (entry.isDirectory())
        await copy(path.join(folder, entry.name), `${relative}/`)
      else if (relative !== "manifest.ts")
        files[relative] = (
          await readFile(path.join(folder, entry.name), "utf8")
        ).replaceAll(
          `data-store-theme="${starter}"`,
          `data-store-theme="${name}"`
        )
    }
  }
  await copy(sourceRoot)
  files["manifest.ts"] =
    `import { defineTheme } from "@workspace/theme-contract/definition"\nexport const definition = defineTheme(${JSON.stringify(definition, null, 2)} as const)\n`
  files["README.md"] = (
    await readFile(new URL("./theme-readme.md", import.meta.url), "utf8")
  )
    .replaceAll("{{themeId}}", name)
    .replaceAll("{{starter}}", starter)
  return files
}
