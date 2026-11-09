import "server-only"
import type { Db } from "mongodb"
import type { ItemInput } from "./contracts.ts"

export type ItemRecord = ItemInput & {
  _id: string
  referenceRevision?: number
  revision: number
  publishedSlugs: Record<string, string>
  createdAt: Date
  updatedAt: Date
  createdBy: string
  updatedBy: string
}
export type ItemState = {
  _id: string
  revision: number
  revalidationPending?: boolean
}
export const items = (db: Db) => db.collection<ItemRecord>("catalogItems")
export const itemState = (db: Db) =>
  db.collection<ItemState>("catalogItemState")
export const ITEM_STATE_ID = "content"

export type ItemCategoryRecord = {
  _id: string
  itemId: string
  categoryId: string
}
export const itemCategories = (db: Db) =>
  db.collection<ItemCategoryRecord>("catalogItemCategories")
