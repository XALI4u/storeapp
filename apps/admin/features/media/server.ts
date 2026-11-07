import "server-only"
import {
  categoryUsesMedia,
  publicCategoryUsesMedia,
} from "@workspace/catalog/categories/server"
import { storefrontLocales } from "@workspace/themes/site"
import { createHash, randomUUID } from "node:crypto"
import { connectDatabase } from "@workspace/database/server"
import {
  isMediaId,
  mediaIds,
  mediaRecords,
  type MediaRecord,
} from "@workspace/database/media"
import { readPresentation, StoreNotReadyError } from "@workspace/database/store"
import {
  getRegisteredTheme,
  parseRegisteredSettings,
} from "@workspace/themes/catalog"
import { getAuthConfig } from "@/server/auth-config"
import { getMediaStorage } from "@/server/media-storage"
import type { MediaItem, MediaPage } from "./contracts"
import { validateImage } from "./image"

const pageSize = 24
const mediaDb = async () => (await connectDatabase(getAuthConfig().database)).db
type ListedMedia = Pick<
  MediaRecord,
  "_id" | "name" | "width" | "height" | "state"
>
const item = (record: ListedMedia): MediaItem => ({
  id: record._id,
  name: record.name,
  width: record.width,
  height: record.height,
  deleting: record.state === "deleting",
})

export async function listMedia(after: string | null): Promise<MediaPage> {
  const records = await mediaRecords(await mediaDb())
    .find<ListedMedia>(
      {
        state: { $in: ["ready", "deleting"] },
        ...(after ? { _id: { $gt: after } } : {}),
      },
      { projection: { _id: 1, name: 1, width: 1, height: 1, state: 1 } }
    )
    .sort({ _id: 1 })
    .limit(pageSize + 1)
    .toArray()
  const items = records.slice(0, pageSize).map(item)
  return { items, next: records.length > pageSize ? items.at(-1)!.id : null }
}

export async function uploadMedia(
  id: string,
  userId: string,
  name: string,
  request: Request
) {
  const { body, ...facts } = await validateImage(request)
  const digest = createHash("sha256").update(body).digest("hex")
  const records = mediaRecords(await mediaDb())
  const reserved = await records.findOneAndUpdate(
    { _id: id },
    {
      $setOnInsert: {
        ...facts,
        state: "pending",
        name,
        digest,
        createdBy: userId,
        createdAt: new Date(),
      },
    },
    { upsert: true, returnDocument: "after" }
  )
  if (!reserved || reserved.digest !== digest || reserved.createdBy !== userId)
    return { status: "conflict" } as const
  if (reserved.state === "ready")
    return { status: "ready", item: item(reserved) } as const
  if (reserved.state !== "pending") return { status: "conflict" } as const

  // Each attempt owns its own key. A retry cannot overwrite the ready object.
  const key = `media/${id}/${randomUUID()}`
  const storage = getMediaStorage()
  const attempt = await records.updateOne(
    { _id: id, state: "pending" },
    { $addToSet: { pendingKeys: key } }
  )
  if (!attempt.matchedCount) {
    const current = await records.findOne({ _id: id, state: "ready" })
    return current
      ? ({ status: "ready", item: item(current) } as const)
      : ({ status: "conflict" } as const)
  }
  const written = await storage.put({ object: { key }, body, ...facts })
  if (!written.ok) {
    if (written.error.outcome === "not-applied")
      await records.updateOne({ _id: id }, { $pull: { pendingKeys: key } })
    return { status: "unavailable" } as const
  }
  const ready = await records.findOneAndUpdate(
    { _id: id, state: "pending" },
    { $set: { state: "ready", key }, $pull: { pendingKeys: key } },
    { returnDocument: "after" }
  )
  if (ready) return { status: "ready", item: item(ready) } as const
  if ((await storage.delete({ key })).ok)
    await records.updateOne({ _id: id }, { $pull: { pendingKeys: key } })
  const current = await records.findOne({ _id: id, state: "ready" })
  return current
    ? ({ status: "ready", item: item(current) } as const)
    : ({ status: "conflict" } as const)
}

export async function removeMedia(id: string) {
  const db = await mediaDb()
  const records = mediaRecords(db)
  const result = await db.client.withSession((session) =>
    session.withTransaction(
      async () => {
        const record = await records.findOne({ _id: id }, { session })
        if (!record || record.state === "deleted")
          return { status: "deleted" } as const
        if (record.state === "pending") return { status: "conflict" } as const
        if (record.state === "deleting")
          return { status: "deleting", record } as const
        const presentation = await readPresentation(db, session).catch(
          (error: unknown) => {
            if (error instanceof StoreNotReadyError && error.reason === "theme")
              return null
            throw error
          }
        )
        if (
          (await categoryUsesMedia(db, id, session)) ||
          (presentation &&
            Object.values(presentation.settings).some((settings) =>
              mediaIds(settings).includes(id)
            ))
        )
          return { status: "inUse" } as const
        // Theme and category writes lock this same record before referencing it.
        await records.updateOne(
          { _id: id, state: "ready" },
          { $set: { state: "deleting" } },
          { session }
        )
        return { status: "deleting", record } as const
      },
      { readPreference: "primary" }
    )
  )
  if (result.status !== "deleting") return result.status
  const storage = getMediaStorage()
  for (const key of [result.record.key, ...(result.record.pendingKeys ?? [])]) {
    if (key && !(await storage.delete({ key })).ok) return "unavailable"
  }
  await records.updateOne(
    { _id: id, state: "deleting" },
    {
      $set: { state: "deleted" },
      $unset: { key: "" },
    }
  )
  return "deleted"
}

export async function mediaResponse(
  id: string,
  publicView: boolean,
  signal: AbortSignal
) {
  const headers = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  }
  const missing = () => new Response(null, { status: 404, headers })
  if (!isMediaId(id)) return missing()
  const db = await mediaDb()
  if (publicView) {
    let themeUsesImage = false
    try {
      const presentation = await readPresentation(db)
      const entry = getRegisteredTheme(presentation.activeTheme)
      const settings = parseRegisteredSettings(
        entry,
        presentation.settings[presentation.activeTheme]
      )
      themeUsesImage = mediaIds(settings).includes(id)
    } catch (error) {
      if (!(error instanceof StoreNotReadyError)) throw error
    }
    if (
      !themeUsesImage &&
      !(await publicCategoryUsesMedia(db, id, storefrontLocales))
    )
      return missing()
  }
  const record = await mediaRecords(db).findOne({ _id: id, state: "ready" })
  if (!record?.key) return missing()
  const result = await getMediaStorage().get({ key: record.key }, { signal })
  if (!result.ok)
    return new Response(null, {
      status: result.error.code === "not-found" ? 404 : 503,
      headers,
    })
  if (
    result.value.metadata.contentType !== record.contentType ||
    result.value.metadata.byteLength !== record.byteLength
  ) {
    await result.value.body.cancel()
    return new Response(null, { status: 503, headers })
  }
  return new Response(result.value.body, {
    headers: {
      ...headers,
      "Content-Type": record.contentType,
      "Content-Length": String(record.byteLength),
    },
  })
}
