import "server-only"
import { connectDatabase } from "@workspace/database/server"
import {
  initializePresentation,
  requestPresentationRevalidation,
  acknowledgePresentation,
} from "@workspace/database/store"
import { getInitialPresentation } from "@workspace/themes/catalog"
import { requestThemeRevalidation } from "@workspace/themes/revalidation"
import { getAuthConfig } from "./auth-config"
import { getThemeRevalidationTarget } from "./theme-config"

/** Called only after committed owner setup, or an explicitly authorized admin action. */
export async function initializeStorePresentation() {
  const { db } = await connectDatabase(getAuthConfig().database)
  await initializePresentation(db, getInitialPresentation())
  const revision = await requestPresentationRevalidation(db)
  try {
    await requestThemeRevalidation(getThemeRevalidationTarget())
    await acknowledgePresentation(db, revision)
    return "saved" as const
  } catch {
    return "savedPending" as const
  }
}
