import "server-only"
import { connectDatabase } from "@workspace/database/server"
import {
  mediaIds,
  publicMediaPath,
  readReadyMedia,
} from "@workspace/database/media"
import {
  readPresentation,
  readStoreProfile,
  StoreNotReadyError,
} from "@workspace/database/store"
import { getRegisteredTheme } from "@workspace/themes/catalog"
import { THEME_CACHE_TAG } from "@workspace/theme-contract"
import { cache } from "react"
import { cacheLife, cacheTag } from "next/cache"
import { presentationSnapshot } from "./presentation-snapshot"
import { getMediaOrigin, getStoreDatabaseConfig } from "./store-config"
import { themeSiteRequirements } from "@workspace/themes/site"
import { checkRegisteredThemeForSite } from "@workspace/themes/catalog"
export const getStorePresentation = cache(async () => readCachedPresentation())
async function readCachedPresentation() {
  "use cache"
  cacheLife("max")
  cacheTag(THEME_CACHE_TAG)
  const { db } = await connectDatabase(getStoreDatabaseConfig())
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
  const entry = getRegisteredTheme(presentation.activeTheme)
  const snapshot = presentationSnapshot(
    entry,
    presentation.settings[presentation.activeTheme],
    store,
    presentation.revision
  )
  const issues = checkRegisteredThemeForSite(
    entry,
    themeSiteRequirements,
    snapshot.settings
  )
  if (issues.length)
    throw new Error(
      `THEME_SITE_INCOMPATIBLE: ${issues.map((issue) => `${issue.code}:${issue.path}`).join(", ")}`
    )
  if (snapshot.kind !== "defined") return snapshot
  const ids = mediaIds(snapshot.settings)
  if (!ids.length) return { ...snapshot, media: {} }
  const media = await readReadyMedia(db, ids)
  const origin = getMediaOrigin()
  return {
    ...snapshot,
    media: Object.fromEntries(
      media.map(({ _id, width, height }) => [
        _id,
        { width, height, src: new URL(publicMediaPath(_id), origin).href },
      ])
    ),
  }
}
