import type { ComponentType, ReactNode } from "react"
import { isThemeId } from "./id.mjs"
export { isThemeId } from "./id.mjs"

// Increment when a change breaks an existing theme's public contract.
export const THEME_CONTRACT_VERSION = 2
export const THEME_REVALIDATION_PATH = "/api/themes/revalidate"
export const THEME_CACHE_TAG = "store:theme"

export type ThemeManifest = {
  id: string
  contractVersion: typeof THEME_CONTRACT_VERSION
  messages: Record<string, { name: string; description: string }>
}

export type ThemeSettings = { accent: string }
export type StoreView = {
  name: string
  locale: string
  direction: "rtl" | "ltr"
}
// Core owns landmarks and request slots. Themes supply only their visual recipe.
export const THEME_LAYOUT_REGIONS = [
  "root",
  "skipLink",
  "header",
  "headerInner",
  "brand",
  "tools",
  "main",
] as const
export type ThemeLayout = Readonly<
  Record<(typeof THEME_LAYOUT_REGIONS)[number], string>
>
export type ThemeHomeProps = { store: StoreView; content: ReactNode }
export type StoreTheme = {
  manifest: ThemeManifest
  layout: ThemeLayout
  Home: ComponentType<ThemeHomeProps>
}

export function validateThemeLayout(value: unknown): ThemeLayout {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_THEME_LAYOUT")
  const data = value as Record<string, unknown>
  if (
    Object.keys(data).length !== THEME_LAYOUT_REGIONS.length ||
    THEME_LAYOUT_REGIONS.some((region) => typeof data[region] !== "string")
  )
    throw new Error("INVALID_THEME_LAYOUT")
  return data as ThemeLayout
}

// The initial visual setting is a CSS hex color, not free-form CSS or Tailwind.
export function parseThemeSettings(value: unknown): ThemeSettings {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_THEME_SETTINGS")
  const data = value as Record<string, unknown>
  if (
    Object.keys(data).length !== 1 ||
    typeof data.accent !== "string" ||
    !/^#[0-9a-f]{6}$/i.test(data.accent)
  )
    throw new Error("INVALID_THEME_SETTINGS")
  return { accent: data.accent }
}

export function validateThemeManifest(value: ThemeManifest) {
  if (!isThemeId(value.id) || value.contractVersion !== THEME_CONTRACT_VERSION)
    throw new Error("INCOMPATIBLE_THEME")
  if (
    !Object.keys(value.messages).length ||
    Object.values(value.messages).some(
      (message) => !message.name?.trim() || !message.description?.trim()
    )
  )
    throw new Error("INVALID_THEME_MESSAGES")
  return value
}
