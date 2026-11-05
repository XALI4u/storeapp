import {
  validateThemeLayout,
  validateThemeManifest,
  type StoreTheme,
} from "@workspace/theme-contract"
import {
  validateThemeImplementation,
  type ThemeImplementation,
} from "@workspace/theme-contract/v3"
import { themeId, type RegisteredTheme } from "./registration.ts"

export type LoadedTheme =
  { version: 2; theme: StoreTheme } | { version: 3; theme: ThemeImplementation }
export type ThemeLoader = () => Promise<{ theme: unknown }>

/** Uses build-time imports supplied by the host; never accepts an import path. */
export function createThemeLoader(
  catalog: readonly RegisteredTheme[],
  loaders: Readonly<Record<string, ThemeLoader>>
) {
  return async (id: string): Promise<LoadedTheme> => {
    const entry = catalog.find((item) => themeId(item) === id)
    if (!entry) throw new Error("UNKNOWN_THEME")
    if (!Object.hasOwn(loaders, id)) throw new Error("THEME_NOT_BUILT")
    const { theme } = await loaders[id]!()
    if (entry.version === 3)
      return {
        version: 3,
        theme: validateThemeImplementation(theme, entry.definition),
      }
    // Preserve the original implementation and its props, without relabelling v2.
    if (
      !theme ||
      typeof theme !== "object" ||
      !("manifest" in theme) ||
      !("Home" in theme) ||
      !("layout" in theme)
    )
      throw new Error("INVALID_THEME_IMPLEMENTATION")
    const legacy = theme as StoreTheme
    validateThemeManifest(legacy.manifest)
    if (legacy.manifest.id !== id || typeof legacy.Home !== "function")
      throw new Error("INVALID_THEME_IMPLEMENTATION")
    validateThemeLayout(legacy.layout)
    return { version: 2, theme: legacy }
  }
}
