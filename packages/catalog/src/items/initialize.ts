import "server-only"
import type { Db } from "mongodb"
import { items, itemState, ITEM_STATE_ID, itemCategories } from "./records.ts"

/** Explicit maintenance; rendering and writes never create indexes. */
export async function initializeItems(db: Db, locales: readonly string[]) {
  if (
    !locales.length ||
    locales.some((locale) => !/^[a-z]{2,3}(?:-[A-Za-z0-9]+)*$/.test(locale))
  )
    throw new Error("INVALID_ITEM_LOCALES")
  const topology = await db.admin().command({ hello: 1 })
  if (!topology.setName && topology.msg !== "isdbgrid")
    throw new Error("DATABASE_TRANSACTIONS_REQUIRED")
  await items(db).createIndex({ imageId: 1 }, { name: "item_media" })
  await items(db).createIndex(
    { status: 1, _id: 1 },
    { name: "item_public_resources" }
  )
  for (const locale of locales) {
    const field = `translations.${locale}.slug`
    await items(db).createIndex(
      { [field]: 1 },
      {
        name: `item_slug_${locale}`,
        unique: true,
        partialFilterExpression: { [field]: { $type: "string" } },
      }
    )
  }
  await itemCategories(db).createIndex(
    { itemId: 1, categoryId: 1 },
    { unique: true, name: "item_category_unique" }
  )
  await itemCategories(db).createIndex(
    { categoryId: 1, itemId: 1 },
    { name: "category_items" }
  )
  await itemState(db).updateOne(
    { _id: ITEM_STATE_ID },
    { $setOnInsert: { revision: 0, revalidationPending: false } },
    { upsert: true }
  )
}
