import "server-only"
import { headers } from "next/headers"
import { connectDatabase } from "@workspace/database/server"
import { readPresentation, StoreNotReadyError } from "@workspace/database/store"
import { requestThemeRevalidation } from "@workspace/themes/revalidation"
import { getAdminAuth } from "@/features/auth/server"
import { getAuthConfig } from "@/server/auth-config"
import { getThemeRevalidationTarget } from "@/server/theme-config"
import {
  completeRevalidation,
  mutateTheme,
  type ThemeOperation,
} from "./mutations"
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
      ...(await readPresentation(
        (await connectDatabase(getAuthConfig().database)).db
      )),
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
const invalidate = () => requestThemeRevalidation(getThemeRevalidationTarget())

export async function changeTheme(operation: ThemeOperation, form: FormData) {
  await requireThemeAccess()
  return mutateTheme(
    (await connectDatabase(getAuthConfig().database)).db,
    operation,
    form,
    invalidate
  )
}

export async function retryThemeRevalidation() {
  await requireThemeAccess()
  const { db } = await connectDatabase(getAuthConfig().database)
  const state = await readPresentation(db)
  return state.revalidationPending
    ? completeRevalidation(db, state.revision, invalidate)
    : "saved"
}
