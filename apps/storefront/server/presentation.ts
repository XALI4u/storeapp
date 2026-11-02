import "server-only"
import { getDatabase } from "@workspace/database/server"
import {
  readPresentation,
  readStoreProfile,
  StoreNotReadyError,
} from "@workspace/database/store"
import { getThemeEntry } from "@workspace/themes/catalog"
import { parseThemeSettings } from "@workspace/theme-contract"
import { getStoreDatabaseConfig } from "./store-config"
export async function getStorePresentation() {
  // The page renderer owns caching, including all theme-derived output.
  const { db } = getDatabase(getStoreDatabaseConfig())
  let store
  let presentation
  try {
    store = await readStoreProfile(db)
    presentation = await readPresentation(db)
  } catch (error) {
    if (error instanceof StoreNotReadyError)
      return { status: "not-ready" } as const
    throw error
  }
  getThemeEntry(presentation.activeTheme)
  return {
    status: "ready" as const,
    store,
    themeId: presentation.activeTheme,
    settings: parseThemeSettings(
      presentation.settings[presentation.activeTheme]
    ),
  }
}
