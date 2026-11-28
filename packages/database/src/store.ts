import "server-only"
import type { ClientSession, Db } from "mongodb"
import { isThemeId } from "@workspace/theme-contract"
import { INSTALLATION_COLLECTION, INSTALLATION_KEY } from "./store-contract.ts"

const PRESENTATION_COLLECTION = "storePresentation"
type Presentation = {
  _id: string
  activeTheme: string
  settings: Record<string, unknown>
  revision: number
  revalidationPending: boolean
}

export class StoreNotReadyError extends Error {
  readonly reason: "installation" | "theme"
  constructor(reason: "installation" | "theme") {
    super(
      reason === "installation"
        ? "STORE_NOT_CONFIGURED"
        : "THEMES_NOT_INITIALIZED"
    )
    this.name = "StoreNotReadyError"
    this.reason = reason
  }
}

export async function readStoreProfile(db: Db) {
  const store = await db
    .collection(INSTALLATION_COLLECTION)
    .findOne(
      { key: INSTALLATION_KEY, status: "complete" },
      { projection: { _id: 0, storeName: 1 } }
    )
  if (!store) throw new StoreNotReadyError("installation")
  if (typeof store.storeName !== "string" || !store.storeName.trim())
    throw new Error("INVALID_STORE_PROFILE")
  return { name: store.storeName }
}

export async function readStoreTimeZone(db: Db) {
  const store = await db.collection(INSTALLATION_COLLECTION).findOne(
    { key: INSTALLATION_KEY, status: "complete" },
    { projection: { _id: 0, timeZone: 1 } }
  )
  if (!store) throw new StoreNotReadyError("installation")
  if (typeof store.timeZone !== "string" || !store.timeZone.trim())
    throw new Error("INVALID_STORE_TIME_ZONE")
  return store.timeZone
}

export async function readPresentation(db: Db, session?: ClientSession) {
  const data = await db
    .collection<Presentation>(PRESENTATION_COLLECTION)
    .findOne(
      { _id: INSTALLATION_KEY },
      {
        session,
        projection: {
          activeTheme: 1,
          settings: 1,
          revision: 1,
          revalidationPending: 1,
        },
      }
    )
  if (!data) throw new StoreNotReadyError("theme")
  if (
    typeof data.activeTheme !== "string" ||
    !data.settings ||
    typeof data.settings !== "object" ||
    Array.isArray(data.settings) ||
    !Number.isSafeInteger(data.revision) ||
    data.revision < 0 ||
    typeof data.revalidationPending !== "boolean"
  )
    throw new Error("INVALID_STORE_PRESENTATION")
  return {
    activeTheme: data.activeTheme,
    settings: data.settings,
    revision: data.revision,
    revalidationPending: data.revalidationPending,
  }
}

/** Explicit operator migration. Existing selections/settings are never overwritten. */
export async function initializePresentation(
  db: Db,
  initial: Pick<Presentation, "activeTheme" | "settings">
) {
  await readStoreProfile(db)
  await db
    .collection<Presentation>(PRESENTATION_COLLECTION)
    .updateOne(
      { _id: INSTALLATION_KEY },
      { $setOnInsert: { ...initial, revision: 0, revalidationPending: true } },
      { upsert: true }
    )
  await db
    .collection<Presentation>(PRESENTATION_COLLECTION)
    .updateOne(
      { _id: INSTALLATION_KEY, revision: { $exists: false } },
      { $set: { revision: 0, revalidationPending: true } }
    )
}

/** Atomic selection + settings; values have already passed the theme contract. */
export async function activatePresentation(
  db: Db,
  id: string,
  settings: { accent: string }
) {
  if (!isThemeId(id)) throw new Error("INVALID_THEME_ID")
  const result = await db
    .collection<Presentation>(PRESENTATION_COLLECTION)
    .findOneAndUpdate(
      { _id: INSTALLATION_KEY },
      {
        $set: {
          activeTheme: id,
          [`settings.${id}`]: settings,
          revalidationPending: true,
        },
        $inc: { revision: 1 },
      },
      { returnDocument: "after" }
    )
  if (!result) throw new Error("THEMES_NOT_INITIALIZED")
  return result.revision
}

export async function acknowledgePresentation(db: Db, revision: number) {
  const result = await db
    .collection<Presentation>(PRESENTATION_COLLECTION)
    .updateOne(
      { _id: INSTALLATION_KEY, revision },
      { $set: { revalidationPending: false } }
    )
  return result.matchedCount === 1
}

export type PresentationChange =
  | { kind: "save"; settings: Readonly<Record<string, unknown>> }
  | { kind: "activate"; initialSettings?: Readonly<Record<string, unknown>> }

/** Compare the revision and update just the selected theme's fields. */
export async function changePresentation(
  db: Db,
  id: string,
  expectedRevision: number,
  change: PresentationChange,
  session?: ClientSession
) {
  if (
    !isThemeId(id) ||
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 0
  )
    throw new Error("INVALID_PRESENTATION_CHANGE")
  const settings =
    change.kind === "save" ? change.settings : change.initialSettings
  const changesPublicView = change.kind === "activate"
  const result = await db
    .collection<Presentation>(PRESENTATION_COLLECTION)
    .findOneAndUpdate(
      { _id: INSTALLATION_KEY, revision: expectedRevision },
      [
        {
          $set: {
            ...(settings === undefined
              ? {}
              : { [`settings.${id}`]: { $literal: settings } }),
            ...(changesPublicView ? { activeTheme: { $literal: id } } : {}),
            revision: { $add: ["$revision", 1] },
            revalidationPending: changesPublicView
              ? true
              : {
                  $or: ["$revalidationPending", { $eq: ["$activeTheme", id] }],
                },
          },
        },
      ],
      {
        returnDocument: "after",
        session,
        projection: { revision: 1, activeTheme: 1, revalidationPending: 1 },
      }
    )
  return result
    ? {
        revision: result.revision,
        revalidationPending: result.revalidationPending,
        changedPublicView: changesPublicView || result.activeTheme === id,
      }
    : null
}

/** Marks an operator-requested refresh without changing the selected theme. */
export async function requestPresentationRevalidation(db: Db) {
  const result = await db
    .collection<Presentation>(PRESENTATION_COLLECTION)
    .findOneAndUpdate(
      { _id: INSTALLATION_KEY },
      { $set: { revalidationPending: true } },
      { returnDocument: "after" }
    )
  if (!result) throw new StoreNotReadyError("theme")
  return result.revision
}
