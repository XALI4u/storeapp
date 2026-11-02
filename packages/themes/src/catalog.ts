import {
  parseThemeSettings,
  validateThemeManifest,
} from "@workspace/theme-contract"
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
export const themeCatalog = [
  { manifest: classic, defaultSettings: classicSettings },
  { manifest: studio, defaultSettings: studioSettings },
  ...customCatalog,
]
const ids = new Set<string>()
for (const entry of themeCatalog) {
  validateThemeManifest(entry.manifest)
  parseThemeSettings(entry.defaultSettings)
  if (ids.has(entry.manifest.id)) throw new Error("DUPLICATE_THEME")
  ids.add(entry.manifest.id)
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
