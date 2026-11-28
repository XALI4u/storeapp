import "server-only"
import type { Db } from "mongodb"
import {
  CATEGORY_LIMITS,
  CategoryError,
  type PublicCategory,
} from "./contracts.ts"
import { categories, type CategoryRecord } from "./records.ts"
import { isCategoryId } from "./validation.ts"

export type CategoryCursor = { position: number; id: string }
export function parseCategoryCursor(value: unknown): CategoryCursor | null {
  if (value === undefined || value === null || value === "") return null
  if (typeof value !== "string") throw new CategoryError("invalid")
  const [position, id, extra] = value.split(":")
  if (
    extra !== undefined ||
    !/^\d+$/.test(position!) ||
    !Number.isSafeInteger(Number(position)) ||
    !isCategoryId(id)
  )
    throw new CategoryError("invalid")
  return { position: Number(position), id }
}

type CategoryIdentity = Pick<CategoryRecord, "_id" | "parentId" | "status"> & {
  translations: Record<string, { slug: string }>
}
function identityProjection(locales: readonly string[]) {
  return {
    _id: 1,
    parentId: 1,
    status: 1,
    ...Object.fromEntries(
      locales.map((locale) => [`translations.${locale}.slug`, 1])
    ),
  }
}
function reader(db: Db, locales: readonly string[]) {
  // One bounded read operation can reuse ancestors without retaining them across requests.
  const parents = new Map<string, Promise<CategoryIdentity | null>>()
  const parent = (id: string) => {
    let pending = parents.get(id)
    if (!pending) {
      pending = categories(db).findOne<CategoryIdentity>(
        { _id: id },
        { projection: identityProjection(locales) }
      )
      parents.set(id, pending)
    }
    return pending
  }
  return async (row: CategoryIdentity) => {
    if (row.status !== "published") return null
    const ancestors: CategoryIdentity[] = [],
      seen = new Set([row._id])
    let id = row.parentId
    while (id) {
      if (seen.has(id)) throw new CategoryError("invalidParent")
      seen.add(id)
      const ancestor = await parent(id)
      if (!ancestor) throw new CategoryError("invalidParent")
      if (ancestor.status !== "published") return null
      ancestors.push(ancestor)
      id = ancestor.parentId
    }
    const translatedSlugs = Object.fromEntries(
      locales
        .filter(
          (locale) =>
            row.translations[locale] &&
            ancestors.every((ancestor) => ancestor.translations[locale])
        )
        .map((locale) => [locale, row.translations[locale]!.slug])
    )
    return Object.keys(translatedSlugs).length ? translatedSlugs : null
  }
}

async function localized(
  resolve: ReturnType<typeof reader>,
  row: CategoryRecord,
  locale: string
) {
  const translatedSlugs = await resolve(row)
  return translatedSlugs?.[locale]
    ? {
        id: row._id,
        parentId: row.parentId,
        ...row.translations[locale]!,
        imageId: row.imageId,
        updatedAt: row.updatedAt.toISOString(),
        translatedSlugs,
      }
    : null
}

export async function readPublicCategory(
  db: Db,
  locale: string,
  slug: string,
  locales: readonly string[]
): Promise<PublicCategory | null> {
  if (!locales.includes(locale) || typeof slug !== "string") return null
  const row = await categories(db).findOne({
    status: "published",
    [`translations.${locale}.slug`]: slug,
  })
  return row ? localized(reader(db, locales), row, locale) : null
}

export async function listPublicCategories(
  db: Db,
  locale: string,
  parentId: string | null,
  after: CategoryCursor | null,
  locales: readonly string[]
) {
  if (
    !locales.includes(locale) ||
    (parentId !== null && !isCategoryId(parentId))
  )
    throw new CategoryError("invalid")
  const resolve = reader(db, locales)
  if (parentId) {
    const parent = await categories(db).findOne({ _id: parentId })
    if (!parent || !(await localized(resolve, parent, locale)))
      return { items: [], next: null }
  }
  const rows = await categories(db)
    .find({
      parentId,
      status: "published",
      [`translations.${locale}.slug`]: { $type: "string" },
      ...(after
        ? {
            $or: [
              { position: { $gt: after.position } },
              { position: after.position, _id: { $gt: after.id } },
            ],
          }
        : {}),
    })
    .sort({ position: 1, _id: 1 })
    .limit(CATEGORY_LIMITS.pageSize + 1)
    .toArray()
  const items: PublicCategory[] = []
  for (const row of rows.slice(0, CATEGORY_LIMITS.pageSize)) {
    const item = await localized(resolve, row, locale)
    if (item) items.push(item)
  }
  const last = rows[CATEGORY_LIMITS.pageSize - 1]
  return {
    items,
    next:
      rows.length > CATEGORY_LIMITS.pageSize && last
        ? `${last.position}:${last._id}`
        : null,
  }
}

/** Sitemap batches are bounded by the protocol's URL budget, never an unbounded find. */
export async function readCategorySitemapBatch(
  db: Db,
  offset: number,
  limit: number,
  locales: readonly string[]
) {
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !Number.isSafeInteger(limit) ||
    limit < 1
  )
    throw new CategoryError("invalid")
  const rows = await categories(db)
    .find<CategoryIdentity & { updatedAt: Date }>(
      { status: "published" },
      { projection: { ...identityProjection(locales), updatedAt: 1 } }
    )
    .sort({ _id: 1 })
    .skip(offset)
    .limit(limit)
    .toArray()
  const resolve = reader(db, locales),
    result: {
      id: string
      updatedAt: string
      translatedSlugs: Readonly<Record<string, string>>
    }[] = []
  for (const row of rows) {
    const translatedSlugs = await resolve(row)
    if (translatedSlugs)
      result.push({
        id: row._id,
        updatedAt: row.updatedAt.toISOString(),
        translatedSlugs,
      })
  }
  return result
}
export async function countPublishedCategories(db: Db) {
  return categories(db).countDocuments({ status: "published" })
}
