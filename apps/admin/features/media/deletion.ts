import "server-only"
import type { connectDatabase } from "@workspace/database/server"
type Db = Awaited<ReturnType<typeof connectDatabase>>["db"]
import { itemUsesMedia } from "@workspace/commerce/catalog/items/server"
import { categoryUsesMedia } from "@workspace/commerce/catalog/categories/server"
import {
  mediaIds,
  mediaRecords,
  type MediaRecord,
} from "@workspace/database/media"
import { readPresentation, StoreNotReadyError } from "@workspace/database/store"
/** Reserves deletion atomically; callers authorize first and delete bytes only after commit. */
export async function beginMediaDeletion(
  db: Db,
  id: string
): Promise<
  | { status: "deleted" | "conflict" | "inUse" }
  | { status: "deleting"; record: MediaRecord }
> {
  const records = mediaRecords(db)
  return await db.client.withSession((session) =>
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
          (await itemUsesMedia(db, id, session)) ||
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
}
