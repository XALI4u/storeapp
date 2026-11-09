import "server-only"
import type { Db } from "mongodb"
import type { CategoryInput } from "./contracts.ts"

export type CategoryRecord = CategoryInput & {
  _id: string
  referenceRevision?: number
  revision: number
  publishedSlugs: Record<string, string>
  createdAt: Date
  updatedAt: Date
  createdBy: string
  updatedBy: string
}
export type CategoryState = {
  _id: string
  revision: number
  revalidationPending?: boolean
}
export const categories = (db: Db) =>
  db.collection<CategoryRecord>("categories")
export const categoryState = (db: Db) =>
  db.collection<CategoryState>("categoryState")
export const CATEGORY_STATE_ID = "tree"
