import { inTransaction } from "../../transaction.ts"
import { offerPriceReferences } from "./offer-references.ts"
import "server-only"
import { randomUUID } from "node:crypto"
import type { ClientSession, Db } from "mongodb"
import type { DatabaseConfig } from "@workspace/database/config"
import { connectDatabase } from "@workspace/database/server"
import { CAPABILITIES as C, type Capability } from "@workspace/auth/access"
import {
  INSTALLATION_COLLECTION,
  INSTALLATION_KEY,
} from "@workspace/database/store-contract"
import { items, itemState, ITEM_STATE_ID } from "../items/records.ts"
import { readDigitalFiles } from "../items/digital-file.ts"
import {
  commerceState,
  optionRecords,
  variantRecords,
  offerRecords,
  skuRecords,
  type VariantRecord,
  type OptionRecord,
  type OfferRecord,
} from "./records.ts"
import {
  VARIANT_LIMITS,
  VARIANT_STATUSES,
  OFFER_MODES,
  VariantError,
  type OfferInput,
  type OfferMode,
  type VariantView,
  type OfferView,
  type OptionView,
  type CatalogPage,
} from "./contracts.ts"
import {
  isVariantId,
  validateVariant,
  validateLabels,
  validateSku,
  variantRecord,
} from "./validation.ts"
const optionView = (row: OptionRecord): OptionView => ({
  id: row._id,
  itemId: row.itemId,
  groupId: row.groupId,
  labels: row.labels,
  revision: row.revision,
})
const variantView = (row: VariantRecord): VariantView => ({
  id: row._id,
  itemId: row.itemId,
  status: row.status,
  sku: row.sku,
  selections: row.selections,
  revision: row.revision,
  published: row.published,
})
const offerView = (row: OfferRecord): OfferView => ({
  id: row._id,
  itemId: row.itemId,
  variantId: row.variantId,
  status: row.status,
  mode: row.mode,
  labels: row.labels,
  revision: row.revision,
  published: row.published,
})
function ids(itemId: string, id?: string | null, revision?: number | null) {
  if (
    !isVariantId(itemId) ||
    (id != null &&
      (!isVariantId(id) || !Number.isSafeInteger(revision) || revision! < 1))
  )
    throw new VariantError("invalid")
}
function cursor(after: string | null) {
  if (after !== null && !isVariantId(after)) throw new VariantError("invalid")
  return after ? { _id: { $gt: after } } : {}
}
function page<T extends { id: string }>(rows: T[]): CatalogPage<T> {
  return {
    items: rows.slice(0, VARIANT_LIMITS.pageSize),
    next:
      rows.length > VARIANT_LIMITS.pageSize
        ? rows[VARIANT_LIMITS.pageSize - 1]!.id
        : null,
  }
}
export function createCommerceService(config: {
  database: DatabaseConfig
  locales: readonly string[]
  authorize: (required: readonly Capability[]) => Promise<string>
}) {
  async function read(required: readonly Capability[]) {
    const userId = await config.authorize(required)
    return { ...(await connectDatabase(config.database)), userId }
  }
  async function write<T>(
    itemId: string,
    required: readonly Capability[],
    run: (
      db: Db,
      session: ClientSession,
      userId: string,
      defaultLocale: string
    ) => Promise<T>,
    existing?: ClientSession
  ) {
    ids(itemId)
    const { db, client, userId } = await read(required)
    const installation = await db
      .collection(INSTALLATION_COLLECTION)
      .findOne(
        { key: INSTALLATION_KEY, status: "complete" },
        { projection: { defaultLocale: 1 }, session: existing }
      )
    if (!installation || !config.locales.includes(installation.defaultLocale))
      throw new VariantError("invalid")
    try {
      return await inTransaction(client, existing, async (session) => {
        if (
          !(await commerceState(db).findOne(
            { _id: "structure", ready: true },
            { session }
          ))
        )
          throw new VariantError("notInitialized")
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
          throw new VariantError("notInitialized")
        if (
          !(
            await items(db).updateOne(
              { _id: itemId },
              { $inc: { referenceRevision: 1 } },
              { session }
            )
          ).matchedCount
        )
          throw new VariantError("invalid")
        return run(db, session, userId, installation.defaultLocale)
      })
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === 11000
      )
        throw new VariantError(
          "keyPattern" in error &&
            JSON.stringify(error.keyPattern).includes("sku")
            ? "duplicateSku"
            : "duplicateCombination"
        )
      throw error
    }
  }
  return {
    async initialized() {
      const { db } = await read([C.catalogRead])
      return Boolean(
        await commerceState(db).findOne({ _id: "structure", ready: true })
      )
    },
    async offerModesByItem(itemIds: readonly string[]) {
      const { db } = await read([C.catalogRead, C.offersRead])
      if (itemIds.some((id) => !isVariantId(id)))
        throw new VariantError("invalid")
      const rows = await offerRecords(db)
        .aggregate<{ _id: string; modes: OfferMode[] }>([
          { $match: { itemId: { $in: itemIds } } },
          { $group: { _id: "$itemId", modes: { $addToSet: "$mode" } } },
        ])
        .toArray()
      return new Map(
        rows.map(({ _id, modes }) => [
          _id,
          OFFER_MODES.filter((mode) => modes.includes(mode)),
        ])
      )
    },
    async simpleSku(itemId: string) {
      ids(itemId)
      const { db } = await read([C.catalogRead])
      const row = await skuRecords(db).findOne({ _id: `item:${itemId}` })
      return { sku: row?.sku ?? null, revision: row?.revision ?? 0 }
    },
    async saveSimpleSku(
      itemId: string,
      expectedRevision: number,
      raw: unknown,
      existing?: ClientSession
    ) {
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)
        throw new VariantError("invalid")
      const sku = validateSku(raw)
      return write(
        itemId,
        [C.catalogWrite],
        async (db, session) => {
          const item = await items(db).findOne({ _id: itemId }, { session })
          if (item?.status !== "draft")
            await config.authorize([C.catalogWrite, C.catalogPublish])
          const id = `item:${itemId}`,
            current = await skuRecords(db).findOne({ _id: id }, { session })
          if ((current?.revision ?? 0) !== expectedRevision)
            throw new VariantError("conflict")
          const revision = expectedRevision + 1
          await skuRecords(db).updateOne(
            { _id: id },
            {
              $set: { itemId, revision, ...(sku ? { sku } : {}) },
              ...(!sku ? { $unset: { sku: "" as const } } : {}),
            },
            { upsert: true, session }
          )
          return { sku, revision }
        },
        existing
      )
    },
    async options(
      itemId: string,
      groupId: string | null,
      after: string | null = null
    ) {
      ids(itemId)
      if (groupId !== null && !isVariantId(groupId))
        throw new VariantError("invalid")
      const { db } = await read([C.catalogRead])
      return page(
        (
          await optionRecords(db)
            .find({ itemId, groupId, ...cursor(after) })
            .sort({ _id: 1 })
            .limit(VARIANT_LIMITS.pageSize + 1)
            .toArray()
        ).map(optionView)
      )
    },
    async variants(itemId: string, after: string | null = null) {
      ids(itemId)
      const { db } = await read([C.catalogRead])
      const result = page(
        (
          await variantRecords(db)
            .find({ itemId, ...cursor(after) })
            .sort({ _id: 1 })
            .limit(VARIANT_LIMITS.pageSize + 1)
            .toArray()
        ).map(variantView)
      )
      const optionIds = new Set(
        result.items.flatMap((row) => Object.entries(row.selections).flat())
      )
      const options = await optionRecords(db)
        .find({ itemId, _id: { $in: [...optionIds] } })
        .toArray()
      const labels = new Map(
        options.map((option) => [option._id, option.labels])
      )
      return {
        ...result,
        items: result.items.map((row) => ({
          ...row,
          choiceLabels: Object.entries(row.selections).map(
            ([group, value]) => ({
              groupId: group,
              group: labels.get(group) ?? {},
              value: labels.get(value) ?? {},
            })
          ),
        })),
      }
    },
    async offers(itemId: string, after: string | null = null) {
      ids(itemId)
      const { db } = await read([C.offersRead])
      return page(
        (
          await offerRecords(db)
            .find({ itemId, ...cursor(after) })
            .sort({ _id: 1 })
            .limit(VARIANT_LIMITS.pageSize + 1)
            .toArray()
        ).map(offerView)
      )
    },
    async saveOption(
      itemId: string,
      groupId: string | null,
      id: string | null,
      revision: number | null,
      raw: unknown,
      existing?: ClientSession
    ) {
      ids(itemId, id, revision)
      if (groupId !== null && !isVariantId(groupId))
        throw new VariantError("invalid")
      return write(
        itemId,
        [C.catalogWrite],
        async (db, session, userId, defaultLocale) => {
          const item = await items(db).findOne({ _id: itemId }, { session })
          if (item?.status !== "draft")
            await config.authorize([C.catalogWrite, C.catalogPublish])
          const current = id
            ? await optionRecords(db).findOne(
                { _id: id, itemId, groupId },
                { session }
              )
            : null
          if (id && (!current || current.revision !== revision))
            throw new VariantError("conflict")
          if (
            groupId &&
            !(await optionRecords(db).findOne(
              { _id: groupId, itemId, groupId: null },
              { session }
            ))
          )
            throw new VariantError("invalidSelection")
          const names = validateLabels(raw, config.locales, defaultLocale)
          if (
            names[defaultLocale] !== current?.labels[defaultLocale] &&
            (await optionRecords(db).findOne(
              {
                itemId,
                groupId,
                [`labels.${defaultLocale}`]: names[defaultLocale],
              },
              { session, projection: { _id: 1 } }
            ))
          )
            throw new VariantError("duplicateOption")
          const row: OptionRecord = {
            _id: id ?? randomUUID(),
            itemId,
            groupId,
            labels: names,
            createdAt: current?.createdAt ?? current?.updatedAt ?? new Date(),
            revision: (current?.revision ?? 0) + 1,
            updatedAt: new Date(),
            updatedBy: userId,
          }
          if (current)
            await optionRecords(db).replaceOne(
              { _id: row._id, revision: revision! },
              row,
              { session }
            )
          else await optionRecords(db).insertOne(row, { session })
          return optionView(row)
        },
        existing
      )
    },
    async removeOption(itemId: string, id: string, revision: number) {
      ids(itemId, id, revision)
      return write(itemId, [C.catalogDelete], async (db, session) => {
        const row = await optionRecords(db).findOne(
          { _id: id, itemId },
          { session }
        )
        if (!row || row.revision !== revision)
          throw new VariantError("conflict")
        const parent = await items(db).findOne({ _id: itemId }, { session })
        if (parent?.status !== "draft")
          await config.authorize([C.catalogDelete, C.catalogPublish])
        if (
          (await optionRecords(db).findOne(
            { itemId, groupId: id },
            { session, projection: { _id: 1 } }
          )) ||
          (await variantRecords(db).findOne(
            row.groupId === null
              ? { itemId, [`selections.${id}`]: { $exists: true } }
              : { itemId, [`selections.${row.groupId}`]: id },
            { session, projection: { _id: 1 } }
          ))
        )
          throw new VariantError("inUse")
        await optionRecords(db).deleteOne({ _id: id, revision }, { session })
      })
    },
    async saveVariant(
      itemId: string,
      id: string | null,
      revision: number | null,
      raw: unknown,
      existing?: ClientSession
    ) {
      ids(itemId, id, revision)
      return write(
        itemId,
        [C.catalogWrite],
        async (db, session, userId) => {
          const current = id
            ? await variantRecords(db).findOne({ _id: id, itemId }, { session })
            : null
          if (id && (!current || current.revision !== revision))
            throw new VariantError("conflict")
          const selections = variantRecord(variantRecord(raw).selections)
          const groupIds = Object.keys(selections)
          if (
            !current?.published &&
            (await optionRecords(db).countDocuments(
              { itemId, groupId: null },
              { session }
            )) !== groupIds.length
          )
            throw new VariantError("invalidSelection")
          const groups = []
          for (const groupId of groupIds) {
            if (!isVariantId(groupId) || !isVariantId(selections[groupId]))
              throw new VariantError("invalidSelection")
            const group = await optionRecords(db).findOne(
              { _id: groupId, itemId, groupId: null },
              { session }
            )
            const value = await optionRecords(db).findOne(
              { _id: selections[groupId] as string, itemId, groupId },
              { session }
            )
            if (!group || !value) throw new VariantError("invalidSelection")
            groups.push({ id: groupId, itemId, valueIds: [value._id] })
          }
          const input = validateVariant(raw, itemId, groups)
          if (
            input.status !== "draft" ||
            (current?.status !== undefined && current.status !== "draft")
          )
            await config.authorize([C.catalogWrite, C.catalogPublish])
          if (
            current?.published &&
            current.combinationKey !== input.combinationKey
          )
            throw new VariantError("compositionLocked")
          const variantId = id ?? randomUUID()
          if (input.sku)
            await skuRecords(db).updateOne(
              { _id: `variant:${variantId}` },
              { $set: { itemId, sku: input.sku } },
              { upsert: true, session }
            )
          else
            await skuRecords(db).deleteOne(
              { _id: `variant:${variantId}` },
              { session }
            )
          const row: VariantRecord = {
            ...input,
            _id: variantId,
            itemId,
            revision: (current?.revision ?? 0) + 1,
            published:
              current?.published === true || input.status === "published",
            updatedAt: new Date(),
            updatedBy: userId,
          }
          if (current)
            await variantRecords(db).replaceOne(
              { _id: variantId, revision: revision! },
              row,
              { session }
            )
          else await variantRecords(db).insertOne(row, { session })
          return variantView(row)
        },
        existing
      )
    },
    async removeVariant(itemId: string, id: string, revision: number) {
      ids(itemId, id, revision)
      return write(itemId, [C.catalogDelete], async (db, session) => {
        const row = await variantRecords(db).findOne(
          { _id: id, itemId },
          { session }
        )
        if (!row || row.revision !== revision)
          throw new VariantError("conflict")
        if (
          row.published ||
          row.status !== "draft" ||
          (await offerRecords(db).findOne(
            { variantId: id },
            { session, projection: { _id: 1 } }
          ))
        )
          throw new VariantError("inUse")
        await variantRecords(db).deleteOne({ _id: id, revision }, { session })
        await skuRecords(db).deleteOne({ _id: `variant:${id}` }, { session })
      })
    },
    async saveOffer(
      itemId: string,
      id: string | null,
      revision: number | null,
      raw: unknown,
      existing?: ClientSession
    ) {
      ids(itemId, id, revision)
      return write(
        itemId,
        [C.offersWrite],
        async (db, session, userId, defaultLocale) => {
          const data = variantRecord(raw)
          if (
            Object.keys(data).some(
              (key) => !["variantId", "status", "mode", "labels"].includes(key)
            ) ||
            (data.variantId !== null && !isVariantId(data.variantId)) ||
            !VARIANT_STATUSES.includes(data.status as OfferInput["status"]) ||
            !OFFER_MODES.includes(data.mode as OfferInput["mode"])
          )
            throw new VariantError("invalid")
          const current = id
            ? await offerRecords(db).findOne({ _id: id, itemId }, { session })
            : null
          if (id && (!current || current.revision !== revision))
            throw new VariantError("conflict")
          if (
            data.status !== "draft" ||
            (current?.status !== undefined && current.status !== "draft")
          )
            await config.authorize([C.offersWrite, C.offersPublish])
          if (
            data.variantId !== null &&
            !(await variantRecords(db).findOne(
              { _id: data.variantId as string, itemId },
              { session }
            ))
          )
            throw new VariantError("invalidSelection")
          if (
            current?.published &&
            (data.variantId !== current.variantId || data.mode !== current.mode)
          )
            throw new VariantError("compositionLocked")
          const product = await items(db).findOne(
            { _id: itemId },
            { session, projection: { editorMode: 1 } }
          )
          if (product?.editorMode && product.editorMode !== data.mode)
            throw new VariantError("invalidSelection")
          if (
            data.mode === "digital" &&
            data.status === "published" &&
            !(await readDigitalFiles(db, [itemId], session)).has(itemId)
          )
            throw new VariantError("missingDigitalFile")
          const row: OfferRecord = {
            _id: id ?? randomUUID(),
            itemId,
            variantId: data.variantId as string | null,
            status: data.status as OfferInput["status"],
            mode: data.mode as OfferInput["mode"],
            labels: validateLabels(data.labels, config.locales, defaultLocale),
            revision: (current?.revision ?? 0) + 1,
            published:
              current?.published === true || data.status === "published",
            updatedAt: new Date(),
            updatedBy: userId,
          }
          if (current)
            await offerRecords(db).replaceOne(
              { _id: row._id, revision: revision! },
              row,
              { session }
            )
          else await offerRecords(db).insertOne(row, { session })
          return offerView(row)
        },
        existing
      )
    },
    async removeOffer(itemId: string, id: string, revision: number) {
      ids(itemId, id, revision)
      return write(itemId, [C.offersDelete], async (db, session) => {
        const row = await offerRecords(db).findOne(
          { _id: id, itemId },
          { session }
        )
        if (!row || row.revision !== revision)
          throw new VariantError("conflict")
        if (
          row.published ||
          row.status !== "draft" ||
          (await offerPriceReferences(db).findOne(
            { offerId: id },
            { session, projection: { _id: 1 } }
          ))
        )
          throw new VariantError("inUse")
        await offerRecords(db).deleteOne({ _id: id, revision }, { session })
      })
    },
  }
}
