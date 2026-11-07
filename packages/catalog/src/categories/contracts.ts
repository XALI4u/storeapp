// Content limits are shared by the category editor and its server validation.
export const CATEGORY_LIMITS = {
  name: 200,
  slug: 200,
  description: 10000,
  seoTitle: 200,
  seoDescription: 500,
  imageAlt: 500,
  pageSize: 20,
} as const
export const CATEGORY_STATUSES = ["draft", "published", "archived"] as const
export const CATEGORY_CACHE_TAG = "store:categories"
export const CATEGORY_REVALIDATION_PATH = "/api/categories/revalidate"
export type CategoryStatus = (typeof CATEGORY_STATUSES)[number]
export type CategoryTranslation = {
  name: string
  slug: string
  description: string
  seoTitle: string
  seoDescription: string
  imageAlt: string
}
export type CategoryInput = {
  parentId: string | null
  position: number
  status: CategoryStatus
  imageId: string | null
  translations: Record<string, CategoryTranslation>
}
export type CategoryView = CategoryInput & {
  id: string
  revision: number
  publishedLocales: readonly string[]
}
export type PublicCategory = {
  id: string
  parentId: string | null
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
export type CategoryErrorCode =
  | "invalid"
  | "forbidden"
  | "notInitialized"
  | "conflict"
  | "duplicateSlug"
  | "invalidParent"
  | "inUse"
  | "slugLocked"
  | "invalidImage"
export class CategoryError extends Error {
  readonly code: CategoryErrorCode
  constructor(code: CategoryErrorCode) {
    super(`CATEGORY_${code}`)
    this.name = "CategoryError"
    this.code = code
  }
}
