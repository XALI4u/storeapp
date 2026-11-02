"use server"
import { revalidatePath } from "next/cache"
import { routes } from "@/config/routes"
import {
  activateTheme,
  retryThemeRevalidation,
  initializeTheme,
} from "./server"
export type ThemeActionState = "idle" | "saved" | "savedPending" | "failed"
export async function initializeThemes(
  _previous: ThemeActionState
): Promise<ThemeActionState> {
  try {
    const result = await initializeTheme()
    revalidatePath(routes.themes)
    return result
  } catch {
    return "failed"
  }
}
export async function saveTheme(
  _previous: ThemeActionState,
  form: FormData
): Promise<ThemeActionState> {
  try {
    const id = form.get("theme")
    if (typeof id !== "string") return "failed"
    const state = await activateTheme(id, { accent: form.get("accent") })
    revalidatePath(routes.themes)
    return state
  } catch {
    return "failed"
  }
}
export async function retryRevalidation(
  _previous: ThemeActionState
): Promise<ThemeActionState> {
  try {
    await retryThemeRevalidation()
    revalidatePath(routes.themes)
    return "saved"
  } catch {
    return "failed"
  }
}
