import "server-only"
import type { ClientSession, Db } from "mongodb"

export type MediaRecord = {
  _id: string
  state: "pending" | "ready" | "deleting" | "deleted"
  name: string
  contentType: string
  byteLength: number
  width: number
  height: number
  digest: string
  createdAt: Date
  createdBy: string
  pendingKeys?: string[]
  key?: string
  referenceRevision?: number
}

export function mediaRecords(db: Db) {
  return db.collection<MediaRecord>("storeMedia")
}

export function isMediaId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      value
    )
  )
}

export function mediaIds(settings: unknown): string[] {
  if (!settings || typeof settings !== "object") return []
  return [
    ...new Set(
      Object.values(settings).flatMap((value) =>
        value?.kind === "media" && isMediaId(value.id) ? [value.id] : []
      )
    ),
  ]
}

export async function readReadyMedia(
  db: Db,
  ids: readonly string[],
  session?: ClientSession
) {
  if (ids.length === 0) return []
  return mediaRecords(db)
    .find<Pick<MediaRecord, "_id" | "key" | "width" | "height">>(
      { _id: { $in: [...ids] }, state: "ready" },
      { session, projection: { _id: 1, key: 1, width: 1, height: 1 } }
    )
    .toArray()
}

export const publicMediaPath = (id: string) =>
  `/api/media/public/${encodeURIComponent(id)}`
