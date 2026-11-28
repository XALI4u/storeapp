import "server-only"

import type { ClientSession, Db } from "mongodb"
import { items } from "./records.ts"
import { isItemId } from "./validation.ts"

export type DigitalFile = { id: string; name: string; byteLength: number }
export const isDigitalId = isItemId

export function digitalObject(id: string) {
  if (!isDigitalId(id)) throw new Error("INVALID_DIGITAL_FILE")
  return { key: "digital/" + id }
}

type Assignment = { _id: string; file: DigitalFile }
const assignments = (db: Db) => db.collection<Assignment>("catalogDigitalFiles")

export async function readDigitalFiles(
  db: Db,
  itemIds: readonly string[],
  session?: ClientSession
) {
  if (!itemIds.length) return new Map<string, DigitalFile>()
  const rows = await assignments(db)
    .find({ _id: { $in: itemIds } }, { session })
    .toArray()
  return new Map(rows.map(({ _id, file }) => [_id, file]))
}

export async function digitalItemExists(
  db: Db,
  itemId: string,
  session?: ClientSession
) {
  return (
    isItemId(itemId) &&
    Boolean(
      await items(db).findOne(
        { _id: itemId },
        { projection: { _id: 1 }, session }
      )
    )
  )
}

// The caller has authorized the operation and confirmed the immutable object was written.
export async function assignDigitalFile(
  db: Db,
  itemId: string,
  file: DigitalFile,
  session?: ClientSession
) {
  if (
    !(await digitalItemExists(db, itemId, session)) ||
    !isDigitalId(file.id) ||
    !Number.isSafeInteger(file.byteLength) ||
    file.byteLength < 1 ||
    !file.name
  )
    throw new Error("INVALID_DIGITAL_FILE")
  await assignments(db).updateOne(
    { _id: itemId },
    { $set: { file } },
    { upsert: true, session }
  )
}
