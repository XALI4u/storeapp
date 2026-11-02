import "server-only"
import { headers } from "next/headers"
import { getDatabase } from "@workspace/database/server"
import {
  acknowledgePresentation,
  activatePresentation,
  readPresentation,
  StoreNotReadyError,
} from "@workspace/database/store"
import { getThemeEntry } from "@workspace/themes/catalog"
import { parseThemeSettings } from "@workspace/theme-contract"
import { requestThemeRevalidation } from "@workspace/themes/revalidation"
import { getAdminAuth } from "@/features/auth/server"
import { getAuthConfig } from "@/server/auth-config"
import { getThemeRevalidationTarget } from "@/server/theme-config"
import { initializeStorePresentation } from "@/server/store-presentation"
export async function requireThemeAccess() {
  const access = await getAdminAuth().getAccess(await headers())
  if (access.status !== "authorized") throw new Error("THEME_ACCESS_DENIED")
}
export async function getThemeState() {
  await requireThemeAccess()
  try {
    return {
      status: "ready" as const,
      ...(await readPresentation(getDatabase(getAuthConfig().database).db)),
    }
  } catch (error) {
    if (error instanceof StoreNotReadyError && error.reason === "theme")
      return { status: "initialization-required" as const }
    throw error
  }
}
export async function initializeTheme() {
  await requireThemeAccess()
  return initializeStorePresentation()
}
export async function activateTheme(id: string, rawSettings: unknown) {
  await requireThemeAccess()
  getThemeEntry(id)
  const settings = parseThemeSettings(rawSettings)
  const target = getThemeRevalidationTarget()
  const { db } = getDatabase(getAuthConfig().database)
  const revision = await activatePresentation(db, id, settings)
  try {
    await requestThemeRevalidation(target)
    await acknowledgePresentation(db, revision)
    return "saved" as const
  } catch {
    return "savedPending" as const
  }
}
export async function retryThemeRevalidation() {
  await requireThemeAccess()
  const { db } = getDatabase(getAuthConfig().database)
  const state = await readPresentation(db)
  await requestThemeRevalidation(getThemeRevalidationTarget())
  await acknowledgePresentation(db, state.revision)
}
