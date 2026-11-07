import "server-only"
import { registeredThemes } from "./catalog"
import { createThemeLoader, type ThemeLoader } from "./loader.ts"
import { customLoaders } from "./generated/loaders"
import { theme as canvas } from "./canvas/theme"
import { definition as classicDefinition } from "./classic/manifest.ts"
import { definition as studioDefinition } from "./studio/manifest.ts"
import type { BuiltinThemeId } from "./builtins.ts"

const builtinLoaders = {
  [classicDefinition.id]: () => import("./classic/theme"),
  [studioDefinition.id]: () => import("./studio/theme"),
  // Register the built-in's client navigation reference in the prerender graph.
  [canvas.definition.id]: async () => ({ theme: canvas }),
} satisfies Record<BuiltinThemeId, ThemeLoader>
const loaders: Record<string, ThemeLoader> = {
  ...builtinLoaders,
  ...customLoaders,
}
export const loadRegisteredTheme = createThemeLoader(registeredThemes, loaders)
export async function loadTheme(id: string) {
  const loaded = await loadRegisteredTheme(id)
  if (loaded.kind !== "legacy") throw new Error("V3_HOST_REQUIRED")
  return loaded.theme
}
