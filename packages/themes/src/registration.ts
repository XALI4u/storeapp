import {
  parseThemeSettings,
  validateThemeManifest,
  type ThemeManifest,
  type ThemeSettings,
} from "@workspace/theme-contract"
import {
  defaultSettings,
  parseSettings,
  validateThemeDefinition,
  validateThemeForSite,
  type ThemeDefinition,
  type SettingsValues,
  type SiteRequirements,
  type ValidationIssue,
} from "@workspace/theme-contract/definition"

export type RegisteredTheme =
  | { kind: "legacy"; manifest: ThemeManifest; defaultSettings: ThemeSettings }
  | {
      kind: "defined"
      definition: ThemeDefinition
      defaultSettings: SettingsValues
    }

export function themeId(entry: RegisteredTheme) {
  return entry.kind === "legacy" ? entry.manifest.id : entry.definition.id
}

export function parseRegisteredSettings(
  entry: RegisteredTheme,
  value: unknown
) {
  return entry.kind === "legacy"
    ? parseThemeSettings(value)
    : parseSettings(entry.definition, value)
}

/** Called by generated catalog imports; this module never imports a renderer. */
export function registerTheme(module: {
  manifest?: unknown
  defaultSettings?: unknown
  definition?: unknown
}): RegisteredTheme {
  if (Object.hasOwn(module, "definition")) {
    if (
      Object.hasOwn(module, "manifest") ||
      Object.hasOwn(module, "defaultSettings")
    )
      throw new Error("AMBIGUOUS_THEME_DEFINITION")
    const definition = validateThemeDefinition(module.definition)
    return {
      kind: "defined",
      definition,
      defaultSettings: defaultSettings(definition),
    }
  }
  if (!module.manifest || typeof module.manifest !== "object")
    throw new Error("INVALID_THEME_MANIFEST")
  const manifest = validateThemeManifest(module.manifest as ThemeManifest)
  return {
    kind: "legacy",
    manifest,
    defaultSettings: parseThemeSettings(module.defaultSettings),
  }
}

export function validateThemeCatalog(entries: readonly RegisteredTheme[]) {
  const ids = new Set<string>()
  for (const entry of entries) {
    const id = themeId(entry)
    if (ids.has(id)) throw new Error(`DUPLICATE_THEME: ${id}`)
    ids.add(id)
  }
  return entries
}

// These are the flows implemented by the existing v2 storefront host. A v2
// Home renderer does not gain arbitrary v3 pages merely by passing version checks.
const legacySources = {
  home: "store-profile",
  login: "customer-login",
  register: "customer-register",
  account: "customer-account",
} as const

export function checkRegisteredThemeForSite(
  entry: RegisteredTheme,
  site: SiteRequirements,
  settings: unknown
): readonly ValidationIssue[] {
  if (entry.kind === "defined") {
    const result = validateThemeForSite(entry.definition, site, settings)
    return result.ok ? [] : result.issues
  }
  const issues: ValidationIssue[] = []
  try {
    parseThemeSettings(settings)
  } catch {
    issues.push({ code: "INVALID_LEGACY_SETTINGS", path: "settings" })
  }
  for (const locale of site.locales)
    if (!Object.hasOwn(entry.manifest.messages, locale))
      issues.push({ code: "UNSUPPORTED_LOCALE", path: locale })
  for (const page of new Set([
    ...site.pageIds,
    ...Object.keys(site.requiredSlots),
  ])) {
    if (!Object.hasOwn(legacySources, page)) {
      issues.push({ code: "MISSING_PAGE", path: `pages.${page}` })
      continue
    }
    const source = legacySources[page as keyof typeof legacySources]
    if (!site.availableSources.includes(source))
      issues.push({
        code: "UNAVAILABLE_SOURCE",
        path: `pages.${page}.${source}`,
      })
    for (const required of site.requiredSlots[page] ?? [])
      if (required !== source && required !== "customer-menu")
        issues.push({
          code: "MISSING_REQUIRED_SLOT",
          path: `pages.${page}.${required}`,
        })
  }
  if (!site.availableSources.includes("customer-menu"))
    issues.push({ code: "UNAVAILABLE_SOURCE", path: "layout.customer-menu" })
  return issues
}
