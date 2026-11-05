import { registerTheme, themeId, validateThemeCatalog } from "./registration.ts"
export { checkRegisteredThemeForSite, themeId } from "./registration.ts"
export type { RegisteredTheme } from "./registration.ts"
import {
  manifest as classic,
  defaultSettings as classicSettings,
} from "./classic/manifest.ts"
import {
  manifest as studio,
  defaultSettings as studioSettings,
} from "./studio/manifest.ts"
import { customCatalog } from "./generated/catalog.ts"

// Deployment initialization owns the initial choice, never a rendering fallback.
export const DEFAULT_THEME_ID = classic.id
export const registeredThemes = validateThemeCatalog([
  registerTheme({ manifest: classic, defaultSettings: classicSettings }),
  registerTheme({ manifest: studio, defaultSettings: studioSettings }),
  ...customCatalog,
])
// Existing v2 admin/initialization remain limited to the renderer they support.
// The v3 host and settings UI consume registeredThemes during their own rollout.
export const themeCatalog = registeredThemes.filter(
  (entry) => entry.version === 2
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
  return {
    activeTheme: DEFAULT_THEME_ID,
    settings: Object.fromEntries(
      themeCatalog.map(({ manifest, defaultSettings }) => [
        manifest.id,
        { ...defaultSettings },
      ])
    ),
  }
}
