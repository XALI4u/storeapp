import "server-only"
import { validateThemeLayout, type StoreTheme } from "@workspace/theme-contract"
import { getThemeEntry } from "./catalog"
import { customLoaders } from "./generated/loaders"

const loaders: Record<string, () => Promise<{ theme: StoreTheme }>> = {
  classic: () => import("./classic/theme"),
  studio: () => import("./studio/theme"),
  ...customLoaders,
}
export async function loadTheme(id: string) {
  getThemeEntry(id)
  const load = loaders[id]
  if (!load) throw new Error("THEME_NOT_BUILT")
  const { theme } = await load()
  if (theme.manifest.id !== id || typeof theme.Home !== "function")
    throw new Error("INVALID_THEME_IMPLEMENTATION")
  validateThemeLayout(theme.layout)
  return theme
}
