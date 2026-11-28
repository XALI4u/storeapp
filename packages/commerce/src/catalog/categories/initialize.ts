import "server-only"
import type { Db } from "mongodb"
import { categories, categoryState, CATEGORY_STATE_ID } from "./records.ts"

/** Explicit maintenance; rendering and writes never create indexes. */
export async function initializeCategories(db: Db, locales: readonly string[]) {
  if (
    !locales.length ||
    locales.some((locale) => !/^[a-z]{2,3}(?:-[A-Za-z0-9]+)*$/.test(locale))
  )
    throw new Error("INVALID_CATEGORY_LOCALES")
  const topology = await db.admin().command({ hello: 1 })
  if (!topology.setName && topology.msg !== "isdbgrid")
    throw new Error("DATABASE_TRANSACTIONS_REQUIRED")
  await categories(db).createIndex(
    { parentId: 1, position: 1, _id: 1 },
    { name: "category_siblings" }
  )
  await categories(db).createIndex(
    { parentId: 1, status: 1, position: 1, _id: 1 },
    { name: "category_public_siblings" }
  )
  await categories(db).createIndex({ imageId: 1 }, { name: "category_media" })
  await categories(db).createIndex(
    { status: 1, _id: 1 },
    { name: "category_public_resources" }
  )
  for (const locale of locales) {
    const field = `translations.${locale}.slug`
    await categories(db).createIndex(
      { [field]: 1 },
      {
        name: `category_slug_${locale}`,
        unique: true,
        partialFilterExpression: { [field]: { $type: "string" } },
      }
    )
  }
  await categoryState(db).updateOne(
    { _id: CATEGORY_STATE_ID },
    { $setOnInsert: { revision: 0, revalidationPending: false } },
    { upsert: true }
  )
}
