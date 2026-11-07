"use server"
import { revalidatePath } from "next/cache"
import { routes } from "@/config/routes"
import { changeTheme, retryThemeRevalidation, initializeTheme } from "./server"
import type { ThemeMutationResult, ThemeOperation } from "./mutations"
export type ThemeActionState = "idle" | "failed" | ThemeMutationResult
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
async function submit(
  operation: ThemeOperation,
  form: FormData
): Promise<ThemeActionState> {
  try {
    const state = await changeTheme(operation, form)
    if (state !== "invalid" && state !== "incompatible")
      revalidatePath(routes.themes)
    return state
  } catch {
    return "failed"
  }
}
export async function saveTheme(_previous: ThemeActionState, form: FormData) {
  return submit("save", form)
}
export async function activateTheme(
  _previous: ThemeActionState,
  form: FormData
) {
  return submit("activate", form)
}
export async function retryRevalidation(
  _previous: ThemeActionState
): Promise<ThemeActionState> {
  try {
    const state = await retryThemeRevalidation()
    revalidatePath(routes.themes)
    return state
  } catch {
    return "failed"
  }
}
