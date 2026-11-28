import "server-only"
import type { Db, Filter } from "mongodb"
import { ITEM_LIMITS, ItemError, type PublicItem } from "./contracts.ts"
import { items, itemCategories, type ItemRecord } from "./records.ts"
import { isItemId } from "./validation.ts"
import { categories } from "../categories/records.ts"
import { readPublicCategory } from "../categories/public.ts"
import { digitalOfferStages } from "../variants/offer-filter.ts"

function localized(
  row: ItemRecord,
  locale: string,
  locales: readonly string[]
): PublicItem {
  const text = row.translations[locale]!
  return {
    id: row._id,
    name: text.name,
    slug: text.slug,
    description: text.description,
    seoTitle: text.seoTitle || text.name,
    seoDescription: text.seoDescription || text.description,
    imageId: row.imageId,
    imageAlt: text.imageAlt,
    updatedAt: row.updatedAt.toISOString(),
    translatedSlugs: Object.fromEntries(
      locales
        .filter((value) => row.translations[value])
        .map((value) => [value, row.translations[value]!.slug])
    ),
  }
}
export function parseItemCursor(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null
  if (!isItemId(value)) throw new ItemError("invalid")
  return value
}
export async function readPublicItem(
  db: Db,
  locale: string,
  slug: string,
  locales: readonly string[]
): Promise<PublicItem | null> {
  if (!locales.includes(locale) || typeof slug !== "string") return null
  const row = await items(db).findOne({
    status: "published",
    [`translations.${locale}.slug`]: slug,
  })
  return row ? localized(row, locale, locales) : null
}
export async function listPublicItems(
  db: Db,
  locale: string,
  locales: readonly string[],
  options: { after?: string | null; categoryId?: string; offerMode?: "digital" } = {}
) {
  if (!locales.includes(locale)) throw new ItemError("invalid")
  const after = parseItemCursor(options.after)
  const filter: Filter<ItemRecord> = {
    status: "published",
    [`translations.${locale}.slug`]: { $type: "string" },
    ...(after ? { _id: { $gt: after } } : {}),
  }
  let rows: ItemRecord[]
  const offerStages = options.offerMode === "digital" ? digitalOfferStages(db, locale, "item") : []
  if (options.categoryId !== undefined) {
    if (!isItemId(options.categoryId)) throw new ItemError("invalidCategory")
    const category = await categories(db).findOne({ _id: options.categoryId })
    const slug = category?.translations[locale]?.slug
    if (!slug || !(await readPublicCategory(db, locale, slug, locales)))
      return { items: [], next: null }
    // The lookup and publication filter precede limit: draft links cannot consume a page.
    rows = await itemCategories(db)
      .aggregate<ItemRecord>([
        {
          $match: {
            categoryId: options.categoryId,
            ...(after ? { itemId: { $gt: after } } : {}),
          },
        },
        { $sort: { itemId: 1 } },
        {
          $lookup: {
            from: "catalogItems",
            localField: "itemId",
            foreignField: "_id",
            as: "item",
          },
        },
        { $unwind: "$item" },
        { $replaceWith: "$item" },
        { $match: filter },
        ...offerStages,
        { $limit: ITEM_LIMITS.pageSize + 1 },
      ])
      .toArray()
  } else if (offerStages.length)
    rows = await items(db).aggregate<ItemRecord>([
      { $match: filter },
      { $sort: { _id: 1 } },
      ...offerStages,
      { $limit: ITEM_LIMITS.pageSize + 1 },
    ]).toArray()
  else
    rows = await items(db)
      .find(filter)
      .sort({ _id: 1 })
      .limit(ITEM_LIMITS.pageSize + 1)
      .toArray()
  const page = rows
    .slice(0, ITEM_LIMITS.pageSize)
    .map((row) => localized(row, locale, locales))
  return {
    items: page,
    next: rows.length > ITEM_LIMITS.pageSize ? page.at(-1)!.id : null,
  }
}

export async function countPublishedItems(db: Db) {
  return items(db).countDocuments({ status: "published" })
}
export async function readItemSitemapBatch(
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
    throw new ItemError("invalid")
  const rows = await items(db)
    .find(
      { status: "published" },
      { projection: { _id: 1, translations: 1, updatedAt: 1 } }
    )
    .sort({ _id: 1 })
    .skip(offset)
    .limit(limit)
    .toArray()
  return rows.map((row) => ({
    id: row._id,
    updatedAt: row.updatedAt.toISOString(),
    translatedSlugs: Object.fromEntries(
      locales
        .filter((locale) => row.translations[locale])
        .map((locale) => [locale, row.translations[locale]!.slug])
    ),
  }))
}
