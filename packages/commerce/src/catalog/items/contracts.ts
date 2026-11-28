// Content limits are shared by the item editor and its server validation.
import type { OfferMode } from "../variants/contracts.ts"
import { CONTENT_LIMITS } from "../content.ts"
export const ITEM_TRANSLATION_FIELDS = Object.keys(CONTENT_LIMITS) as (keyof ItemTranslation)[]
export const ITEM_LIMITS = { ...CONTENT_LIMITS, pageSize: 20 } as const
export const ITEM_STATUSES = ["draft", "published", "archived"] as const
export const ITEM_CACHE_TAG = "store:items"
export const ITEM_REVALIDATION_PATH = "/api/items/revalidate"
export type ItemStatus = (typeof ITEM_STATUSES)[number]
export type ItemTranslation = {
  name: string
  slug: string
  description: string
  seoTitle: string
  seoDescription: string
  imageAlt: string
}
export type ItemInput = {
  /** Product type selected at creation. Absent on older products. */
  editorMode?: OfferMode
  status: ItemStatus
  imageId: string | null
  translations: Record<string, ItemTranslation>
}
export type ItemView = ItemInput & {
  id: string
  revision: number
  publishedLocales: readonly string[]
}
export type PublicItem = {
  id: string
  name: string
  slug: string
  description: string
  seoTitle: string
  seoDescription: string
  imageId: string | null
  imageAlt: string
  updatedAt: string
  translatedSlugs: Readonly<Record<string, string>>
}
export type ItemErrorCode =
  | "invalid"
  | "forbidden"
  | "notInitialized"
  | "conflict"
  | "duplicateSlug"
  | "invalidCategory"
  | "inUse"
  | "slugLocked"
  | "invalidImage"
export class ItemError extends Error {
  readonly code: ItemErrorCode
  constructor(code: ItemErrorCode) {
    super(`ITEM_${code}`)
    this.name = "ItemError"
    this.code = code
  }
}
