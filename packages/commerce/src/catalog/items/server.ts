import { skuRecords, itemHasCommerceReferences } from "../variants/records.ts"
import "server-only"
import { categories as categoryRecords } from "../categories/records.ts"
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
import { ITEM_LIMITS, ItemError, type ItemView } from "./contracts.ts"
import {
  items,
  itemCategories,
  itemState,
  ITEM_STATE_ID,
  type ItemRecord,
} from "./records.ts"
import { isItemId, validateItem } from "./validation.ts"

async function writeCategoryLink(
  db: Db,
  session: ClientSession,
  id: string,
  categoryId: string,
  linked: boolean
) {
  if (!isItemId(categoryId)) throw new ItemError("invalidCategory")
  const category = await categoryRecords(db).updateOne(
    { _id: categoryId },
    { $inc: { referenceRevision: 1 } },
    { session }
  )
  if (!category.matchedCount) throw new ItemError("invalidCategory")
  if (linked)
    await itemCategories(db).updateOne(
      { itemId: id, categoryId },
      { $setOnInsert: { _id: randomUUID(), itemId: id, categoryId } },
      { upsert: true, session }
    )
  else
    await itemCategories(db).deleteOne({ itemId: id, categoryId }, { session })
}

const view = (row: ItemRecord): ItemView => ({
  id: row._id,
  ...(row.editorMode && { editorMode: row.editorMode }),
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

export function createItemService(config: {
  database: DatabaseConfig
  locales: readonly string[]
  authorize: (required: readonly Capability[]) => Promise<string>
}) {
  async function database(required: readonly Capability[]) {
    const userId = await config.authorize(required)
    return { ...(await connectDatabase(config.database)), userId }
  }
  return {
    async list(after: string | null = null) {
      const { db } = await database([C.catalogRead])
      if (after !== null && !isItemId(after)) throw new ItemError("invalid")
      const initialized = Boolean(
        await itemState(db).findOne({ _id: ITEM_STATE_ID })
      )
      const rows = await items(db)
        .find(after ? { _id: { $gt: after } } : {}, { projection })
        .sort({ _id: 1 })
        .limit(ITEM_LIMITS.pageSize + 1)
        .toArray()
      const page = rows.slice(0, ITEM_LIMITS.pageSize).map(view)
      return {
        initialized,
        items: page,
        next: rows.length > ITEM_LIMITS.pageSize ? page.at(-1)!.id : null,
      }
    },
    async publication() {
      const { db } = await database([C.catalogRead])
      const state = await itemState(db).findOne({ _id: ITEM_STATE_ID })
      return state
        ? {
            revision: state.revision,
            revalidationPending: state.revalidationPending === true,
          }
        : null
    },
    async get(id: string) {
      const { db } = await database([C.catalogRead])
      if (!isItemId(id)) return null
      const row = await items(db).findOne({ _id: id }, { projection })
      return row ? view(row) : null
    },
    async save(
      id: string | null,
      expectedRevision: number | null,
      raw: unknown,
      afterSave?: (
        db: Db,
        itemId: string,
        session: ClientSession,
        item: ItemView
      ) => Promise<void>,
      initialCategory?: string
    ) {
      const { db, client, userId } = await database([C.catalogWrite])
      if (id !== null && !isItemId(id)) throw new ItemError("invalid")
      if (
        id !== null &&
        (!Number.isSafeInteger(expectedRevision) || expectedRevision! < 1)
      )
        throw new ItemError("invalid")
      const installation = await db
        .collection(INSTALLATION_COLLECTION)
        .findOne(
          { key: INSTALLATION_KEY, status: "complete" },
          { projection: { defaultLocale: 1 } }
        )
      if (!installation || !config.locales.includes(installation.defaultLocale))
        throw new ItemError("invalid")
      const input = validateItem(
        raw,
        config.locales,
        installation.defaultLocale
      )
      const itemId = id ?? randomUUID(),
        now = new Date()
      try {
        return await client.withSession((session) =>
          session.withTransaction(
            async () => {
              // Serialize content changes and invalidation acknowledgement within this domain.
              if (
                !(
                  await itemState(db).updateOne(
                    { _id: ITEM_STATE_ID },
                    {
                      $inc: { revision: 1 },
                      $set: { revalidationPending: true },
                    },
                    { session }
                  )
                ).matchedCount
              )
                throw new ItemError("notInitialized")
              const current = id
                ? await items(db).findOne({ _id: id }, { session })
                : null
              if (id && (!current || current.revision !== expectedRevision))
                throw new ItemError("conflict")
              if (current && input.editorMode !== undefined && input.editorMode !== current.editorMode)
                throw new ItemError("invalid")
              if (
                input.status !== "draft" ||
                (current?.status !== undefined && current.status !== "draft")
              )
                await config.authorize([C.catalogWrite, C.catalogPublish])
              const publishedSlugs = { ...current?.publishedSlugs }
              for (const [locale, slug] of Object.entries(publishedSlugs)) {
                if (input.translations[locale]?.slug !== slug)
                  throw new ItemError("slugLocked")
              }
              if (input.imageId) {
                const image = await mediaRecords(db).updateOne(
                  { _id: input.imageId, state: "ready" },
                  { $inc: { referenceRevision: 1 } },
                  { session }
                )
                if (!image.matchedCount) throw new ItemError("invalidImage")
              }
              if (input.status === "published")
                for (const [locale, text] of Object.entries(input.translations))
                  publishedSlugs[locale] = text.slug
              const row: ItemRecord = {
                ...(current?.editorMode && { editorMode: current.editorMode }),
                ...input,
                _id: itemId,
                revision: (current?.revision ?? 0) + 1,
                publishedSlugs,
                createdAt: current?.createdAt ?? now,
                createdBy: current?.createdBy ?? userId,
                updatedAt: now,
                updatedBy: userId,
              }
              if (current)
                await items(db).replaceOne(
                  { _id: itemId, revision: expectedRevision! },
                  row,
                  { session }
                )
              else {
                await items(db).insertOne(row, { session })
                if (initialCategory !== undefined) {
                  await config.authorize([C.catalogWrite, C.categoriesRead])
                  await writeCategoryLink(
                    db,
                    session,
                    itemId,
                    initialCategory,
                    true
                  )
                }
              }
              const item = view(row)
              await afterSave?.(db, itemId, session, item)
              return item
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
          throw new ItemError("duplicateSlug")
        throw error
      }
    },
    async categories(id: string, after: string | null = null) {
      const { db } = await database([C.catalogRead, C.categoriesRead])
      if (!isItemId(id) || (after !== null && !isItemId(after)))
        throw new ItemError("invalid")
      const rows = await itemCategories(db)
        .find({ itemId: id, ...(after ? { categoryId: { $gt: after } } : {}) })
        .sort({ categoryId: 1 })
        .limit(ITEM_LIMITS.pageSize + 1)
        .toArray()
      const page = rows
        .slice(0, ITEM_LIMITS.pageSize)
        .map((row) => row.categoryId)
      return {
        items: page,
        categories: (
          await categoryRecords(db)
            .find(
              { _id: { $in: page } },
              { projection: { _id: 1, translations: 1 } }
            )
            .toArray()
        ).map((row) => ({
          id: row._id,
          translations: Object.fromEntries(
            Object.entries(row.translations).map(([locale, text]) => [
              locale,
              { name: text.name },
            ])
          ),
        })),
        next: rows.length > ITEM_LIMITS.pageSize ? page.at(-1)! : null,
      }
    },
    async linkCategory(
      id: string,
      categoryId: string,
      expectedRevision: number,
      linked: boolean
    ) {
      const { db, client, userId } = await database([
        C.catalogWrite,
        C.categoriesRead,
      ])
      if (
        !isItemId(id) ||
        !isItemId(categoryId) ||
        !Number.isSafeInteger(expectedRevision) ||
        expectedRevision < 1 ||
        typeof linked !== "boolean"
      )
        throw new ItemError("invalid")
      return client.withSession((session) =>
        session.withTransaction(
          async () => {
            const row = await items(db).findOne({ _id: id }, { session })
            if (!row || row.revision !== expectedRevision)
              throw new ItemError("conflict")
            if (row.status !== "draft")
              await config.authorize([C.catalogWrite, C.catalogPublish])
            await writeCategoryLink(db, session, id, categoryId, linked)
            await items(db).updateOne(
              { _id: id, revision: expectedRevision },
              {
                $inc: { revision: 1 },
                $set: { updatedAt: new Date(), updatedBy: userId },
              },
              { session }
            )
            const state = await itemState(db).updateOne(
              { _id: ITEM_STATE_ID },
              { $inc: { revision: 1 }, $set: { revalidationPending: true } },
              { session }
            )
            if (!state.matchedCount) throw new ItemError("notInitialized")
            return { revision: expectedRevision + 1 }
          },
          { readPreference: "primary" }
        )
      )
    },
    async remove(id: string, expectedRevision: number) {
      const { db, client } = await database([C.catalogDelete])
      if (
        !isItemId(id) ||
        !Number.isSafeInteger(expectedRevision) ||
        expectedRevision < 1
      )
        throw new ItemError("invalid")
      await client.withSession((session) =>
        session.withTransaction(
          async () => {
            if (
              !(
                await itemState(db).updateOne(
                  { _id: ITEM_STATE_ID },
                  {
                    $inc: { revision: 1 },
                    $set: { revalidationPending: true },
                  },
                  { session }
                )
              ).matchedCount
            )
              throw new ItemError("notInitialized")
            const row = await items(db).findOne({ _id: id }, { session })
            if (!row || row.revision !== expectedRevision)
              throw new ItemError("conflict")
            // Published links are retained through archiving, not destructive deletion.
            if (
              (await itemHasCommerceReferences(db, id, session)) ||
              row.status !== "draft" ||
              Object.keys(row.publishedSlugs).length ||
              (await itemCategories(db).findOne(
                { itemId: id },
                { session, projection: { _id: 1 } }
              ))
            )
              throw new ItemError("inUse")
            await skuRecords(db).deleteOne({ _id: `item:${id}` }, { session })
            await items(db).deleteOne(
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

/** Called only after an authorized mutation or an authorized explicit retry. */
export async function completeItemRevalidation(
  db: Db,
  invalidate: () => Promise<void>
) {
  const state = await itemState(db).findOne({ _id: ITEM_STATE_ID })
  if (!state?.revalidationPending) return true
  try {
    await invalidate()
    const result = await itemState(db).updateOne(
      { _id: ITEM_STATE_ID, revision: state.revision },
      { $set: { revalidationPending: false } }
    )
    return result.matchedCount === 1
  } catch {
    return false
  }
}

export async function itemUsesMedia(
  db: Db,
  id: string,
  session?: ClientSession
) {
  return Boolean(
    await items(db).findOne(
      { imageId: id },
      { session, projection: { _id: 1 } }
    )
  )
}
export async function publicItemUsesMedia(
  db: Db,
  id: string,
  locales: readonly string[]
) {
  return Boolean(
    await items(db).findOne(
      {
        imageId: id,
        status: "published",
        $or: locales.map((locale) => ({
          [`translations.${locale}.slug`]: { $type: "string" },
        })),
      },
      { projection: { _id: 1 } }
    )
  )
}
