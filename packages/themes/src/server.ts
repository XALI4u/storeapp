import "server-only"
import { registeredThemes } from "./catalog"
import { createThemeLoader, type ThemeLoader } from "./loader.ts"
import { customLoaders } from "./generated/loaders"

const loaders: Record<string, ThemeLoader> = {
  classic: () => import("./classic/theme"),
  studio: () => import("./studio/theme"),
  ...customLoaders,
}
export const loadRegisteredTheme = createThemeLoader(registeredThemes, loaders)
export async function loadTheme(id: string) {
  const loaded = await loadRegisteredTheme(id)
  if (loaded.version !== 2) throw new Error("V3_HOST_REQUIRED")
  return loaded.theme
}
