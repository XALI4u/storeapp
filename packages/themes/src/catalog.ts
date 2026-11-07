import {
  checkRegisteredThemeForSite,
  registerTheme,
  themeId,
  validateThemeCatalog,
} from "./registration.ts"
import { themeSiteRequirements } from "./site.ts"
export {
  checkRegisteredThemeForSite,
  parseRegisteredSettings,
  themeId,
} from "./registration.ts"
export type { RegisteredTheme } from "./registration.ts"
import { definition as classic } from "./classic/manifest.ts"
import { definition as studio } from "./studio/manifest.ts"
import { customCatalog } from "./generated/catalog.ts"
import { definition as canvas } from "./canvas/manifest.ts"

// Deployment initialization owns the initial choice, never a rendering fallback.
export const DEFAULT_THEME_ID = classic.id
export const registeredThemes = validateThemeCatalog([
  registerTheme({ definition: classic }),
  registerTheme({ definition: studio }),
  registerTheme({ definition: canvas }),
  ...customCatalog,
])
// Compatibility export for consumers that still use the original contract.
export const themeCatalog = registeredThemes.filter(
  (entry) => entry.kind === "legacy"
)
export function getRegisteredTheme(id: string) {
  const entry = registeredThemes.find((item) => themeId(item) === id)
  if (!entry) throw new Error("UNKNOWN_THEME")
  return entry
}
export function getThemeEntry(id: string) {
  const entry = themeCatalog.find((item) => item.manifest.id === id)
  if (!entry) throw new Error("UNKNOWN_THEME")
  return entry
}

/** Explicit first-install defaults, shared by setup and operator tooling. */
export function getInitialPresentation() {
  // Start with the first compatible entry in catalog order. Classic comes first.
  const initial = registeredThemes.find(
    (entry) =>
      !checkRegisteredThemeForSite(
        entry,
        themeSiteRequirements,
        entry.defaultSettings
      ).length
  )
  if (!initial) throw new Error("NO_COMPATIBLE_INITIAL_THEME")
  return {
    activeTheme: themeId(initial),
    settings: Object.fromEntries(
      registeredThemes.map((entry) => [
        themeId(entry),
        { ...entry.defaultSettings },
      ])
    ),
  }
}
