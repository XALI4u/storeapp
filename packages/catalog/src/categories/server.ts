import "server-only"
import { itemCategories } from "../items/records.ts"
import { randomUUID } from "node:crypto"
import type { ClientSession, Db } from "mongodb"
import { CAPABILITIES as C, type Capability } from "@workspace/auth/access"
import { connectDatabase } from "@workspace/database/server"
import type { DatabaseConfig } from "@workspace/database/config"
import {
  INSTALLATION_COLLECTION,
  INSTALLATION_KEY,
} from "@workspace/database/store-contract"
import { mediaRecords } from "@workspace/database/media"
import {
  CATEGORY_LIMITS,
  CategoryError,
  type CategoryView,
} from "./contracts.ts"
import {
  categories,
  categoryState,
  CATEGORY_STATE_ID,
  type CategoryRecord,
} from "./records.ts"
import { isCategoryId, validateCategory } from "./validation.ts"

const view = (row: CategoryRecord): CategoryView => ({
  id: row._id,
  parentId: row.parentId,
  position: row.position,
  status: row.status,
  imageId: row.imageId,
  translations: row.translations,
  revision: row.revision,
  publishedLocales: Object.keys(row.publishedSlugs),
})
const projection = {
  createdBy: 0,
  updatedBy: 0,
  createdAt: 0,
  updatedAt: 0,
} as const

async function ancestors(db: Db, id: string | null, session?: ClientSession) {
  const result: CategoryRecord[] = [],
    seen = new Set<string>()
  while (id) {
    if (seen.has(id)) throw new CategoryError("invalidParent")
    seen.add(id)
    const parent = await categories(db).findOne({ _id: id }, { session })
    if (!parent) throw new CategoryError("invalidParent")
    result.push(parent)
    id = parent.parentId
  }
  return result
}

export function createCategoryService(config: {
  database: DatabaseConfig
  locales: readonly string[]
  authorize: (required: readonly Capability[]) => Promise<string>
}) {
  async function database(required: readonly Capability[]) {
    const userId = await config.authorize(required)
    return { ...(await connectDatabase(config.database)), userId }
  }
  return {
    async list(
      parentId: string | null,
      after: { position: number; id: string } | null = null
    ) {
      const { db } = await database([C.categoriesRead])
      if (parentId !== null && !isCategoryId(parentId))
        throw new CategoryError("invalidParent")
      if (
        after &&
        (!isCategoryId(after.id) ||
          !Number.isSafeInteger(after.position) ||
          after.position < 0)
      )
        throw new CategoryError("invalid")
      const initialized = Boolean(
        await categoryState(db).findOne({ _id: CATEGORY_STATE_ID })
      )
      const parents = await ancestors(db, parentId)
      const rows = await categories(db)
        .find(
          {
            parentId,
            ...(after
              ? {
                  $or: [
                    { position: { $gt: after.position } },
                    { position: after.position, _id: { $gt: after.id } },
                  ],
                }
              : {}),
          },
          { projection }
        )
        .sort({ position: 1, _id: 1 })
        .limit(CATEGORY_LIMITS.pageSize + 1)
        .toArray()
      const more = rows.length > CATEGORY_LIMITS.pageSize
      const items = rows.slice(0, CATEGORY_LIMITS.pageSize).map(view)
      const last = items.at(-1)
      return {
        initialized,
        parents: parents.reverse().map(view),
        items,
        next: more && last ? { position: last.position, id: last.id } : null,
      }
    },
    async publication() {
      const { db } = await database([C.categoriesRead])
      const state = await categoryState(db).findOne({ _id: CATEGORY_STATE_ID })
      return state
        ? {
            revision: state.revision,
            revalidationPending: state.revalidationPending === true,
          }
        : null
    },
    async get(id: string) {
      const { db } = await database([C.categoriesRead])
      if (!isCategoryId(id)) return null
      const row = await categories(db).findOne({ _id: id }, { projection })
      return row ? view(row) : null
    },
    async save(
      id: string | null,
      expectedRevision: number | null,
      raw: unknown
    ) {
      const { db, client, userId } = await database([C.categoriesWrite])
      if (id !== null && !isCategoryId(id)) throw new CategoryError("invalid")
      if (
        id !== null &&
        (!Number.isSafeInteger(expectedRevision) || expectedRevision! < 1)
      )
        throw new CategoryError("invalid")
      const installation = await db
        .collection(INSTALLATION_COLLECTION)
        .findOne(
          { key: INSTALLATION_KEY, status: "complete" },
          { projection: { defaultLocale: 1 } }
        )
      if (!installation || !config.locales.includes(installation.defaultLocale))
        throw new CategoryError("invalid")
      const input = validateCategory(
        raw,
        config.locales,
        installation.defaultLocale
      )
      const categoryId = id ?? randomUUID(),
        now = new Date()
      try {
        return await client.withSession((session) =>
          session.withTransaction(
            async () => {
              // Every writer touches this row, preventing concurrent tree write skew.
              if (
                !(
                  await categoryState(db).updateOne(
                    { _id: CATEGORY_STATE_ID },
                    {
                      $inc: { revision: 1 },
                      $set: { revalidationPending: true },
                    },
                    { session }
                  )
                ).matchedCount
              )
                throw new CategoryError("notInitialized")
              const current = id
                ? await categories(db).findOne({ _id: id }, { session })
                : null
              if (id && (!current || current.revision !== expectedRevision))
                throw new CategoryError("conflict")
              if (
                input.status !== "draft" ||
                (current?.status !== undefined && current.status !== "draft")
              )
                await config.authorize([C.categoriesWrite, C.categoriesPublish])
              const parents = await ancestors(db, input.parentId, session)
              if (
                input.parentId === categoryId ||
                parents.some((parent) => parent._id === categoryId)
              )
                throw new CategoryError("invalidParent")
              const publishedSlugs = { ...current?.publishedSlugs }
              for (const [locale, slug] of Object.entries(publishedSlugs)) {
                if (input.translations[locale]?.slug !== slug)
                  throw new CategoryError("slugLocked")
              }
              if (input.imageId) {
                const image = await mediaRecords(db).updateOne(
                  { _id: input.imageId, state: "ready" },
                  { $inc: { referenceRevision: 1 } },
                  { session }
                )
                if (!image.matchedCount) throw new CategoryError("invalidImage")
              }
              if (input.status === "published")
                for (const [locale, text] of Object.entries(input.translations))
                  publishedSlugs[locale] = text.slug
              const row: CategoryRecord = {
                ...input,
                _id: categoryId,
                revision: (current?.revision ?? 0) + 1,
                publishedSlugs,
                createdAt: current?.createdAt ?? now,
                createdBy: current?.createdBy ?? userId,
                updatedAt: now,
                updatedBy: userId,
              }
              if (current)
                await categories(db).replaceOne(
                  { _id: categoryId, revision: expectedRevision! },
                  row,
                  { session }
                )
              else await categories(db).insertOne(row, { session })
              return view(row)
            },
            { readPreference: "primary" }
          )
        )
      } catch (error) {
        if (
          error &&
          typeof error === "object" &&
          "code" in error &&
          error.code === 11000
        )
          throw new CategoryError("duplicateSlug")
        throw error
      }
    },
    async remove(id: string, expectedRevision: number) {
      const { db, client } = await database([C.categoriesDelete])
      if (
        !isCategoryId(id) ||
        !Number.isSafeInteger(expectedRevision) ||
        expectedRevision < 1
      )
        throw new CategoryError("invalid")
      await client.withSession((session) =>
        session.withTransaction(
          async () => {
            if (
              !(
                await categoryState(db).updateOne(
                  { _id: CATEGORY_STATE_ID },
                  {
                    $inc: { revision: 1 },
                    $set: { revalidationPending: true },
                  },
                  { session }
                )
              ).matchedCount
            )
              throw new CategoryError("notInitialized")
            const row = await categories(db).findOne({ _id: id }, { session })
            if (!row || row.revision !== expectedRevision)
              throw new CategoryError("conflict")
            // Published links are retained through archiving, not destructive deletion.
            if (
              (await itemCategories(db).findOne(
                { categoryId: id },
                { session, projection: { _id: 1 } }
              )) ||
              Object.keys(row.publishedSlugs).length ||
              (await categories(db).findOne(
                { parentId: id },
                { session, projection: { _id: 1 } }
              ))
            )
              throw new CategoryError("inUse")
            await categories(db).deleteOne(
              { _id: id, revision: expectedRevision },
              { session }
            )
          },
          { readPreference: "primary" }
        )
      )
    },
  }
}

export { readPublicCategory } from "./public.ts"

/** Called only after an authorized mutation or an authorized explicit retry. */
export async function completeCategoryRevalidation(
  db: Db,
  invalidate: () => Promise<void>
) {
  const state = await categoryState(db).findOne({ _id: CATEGORY_STATE_ID })
  if (!state?.revalidationPending) return true
  try {
    await invalidate()
    const result = await categoryState(db).updateOne(
      { _id: CATEGORY_STATE_ID, revision: state.revision },
      { $set: { revalidationPending: false } }
    )
    return result.matchedCount === 1
  } catch {
    return false
  }
}

export async function categoryUsesMedia(
  db: Db,
  id: string,
  session?: ClientSession
) {
  return Boolean(
    await categories(db).findOne(
      { imageId: id },
      { session, projection: { _id: 1 } }
    )
  )
}
export async function publicCategoryUsesMedia(
  db: Db,
  id: string,
  locales: readonly string[]
) {
  const cursor = categories(db).find({ imageId: id, status: "published" })
  for await (const row of cursor) {
    const parents = await ancestors(db, row.parentId)
    if (
      locales.some(
        (locale) =>
          row.translations[locale] &&
          parents.every(
            (parent) =>
              parent.status === "published" && parent.translations[locale]
          )
      )
    )
      return true
  }
  return false
}
