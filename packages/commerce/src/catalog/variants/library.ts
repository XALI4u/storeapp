import "server-only"
import { createHash } from "node:crypto"
import type { Db, ClientSession } from "mongodb"
import {
  INSTALLATION_COLLECTION,
  INSTALLATION_KEY,
} from "@workspace/database/store-contract"
import {
  VariantError,
  VARIANT_LIMITS,
  type Labels,
  type OptionBlueprint,
} from "./contracts.ts"
import {
  isVariantId,
  sortedSelections,
  validateLabels,
  variantRecord,
} from "./validation.ts"
import { optionRecords, variantRecords } from "./records.ts"
import type { createCommerceService } from "./server.ts"
import type { ItemStatus } from "../items/contracts.ts"

const library = (db: Db) =>
  db.collection<OptionBlueprint & { _id: string }>("catalogVariantLibrary")

export async function libraryLocale(
  db: Db,
  locales: readonly string[],
  session?: ClientSession
): Promise<string> {
  const installation = await db
    .collection(INSTALLATION_COLLECTION)
    .findOne(
      { key: INSTALLATION_KEY, status: "complete" },
      { session, projection: { defaultLocale: 1 } }
    )
  const locale = installation?.defaultLocale
  if (!locales.includes(locale)) throw new VariantError("notInitialized")
  return locale
}

async function readBlueprint(
  db: Db,
  locales: readonly string[],
  raw: unknown,
  session?: ClientSession
) {
  const locale = await libraryLocale(db, locales, session)
  const data = variantRecord(raw)
  if (!Array.isArray(data.groups) || !data.groups.length)
    throw new VariantError("invalidSelection")
  const labels = (raw: unknown) => {
    const valid = validateLabels(raw, locales, locale)
    return Object.fromEntries(
      locales.filter((key) => valid[key]).map((key) => [key, valid[key]!])
    )
  }
  const groups: OptionBlueprint["groups"] = data.groups.map((rawGroup) => {
    const group = variantRecord(rawGroup)
    if (!Array.isArray(group.values) || !group.values.length)
      throw new VariantError("invalidSelection")
    const values = group.values.map(labels)
    const index = group.selected
    if (
      index !== null &&
      (typeof index !== "number" ||
        !Number.isSafeInteger(index) ||
        index < 0 ||
        index >= values.length)
    )
      throw new VariantError("invalidSelection")
    if (new Set(values.map((value) => value[locale])).size !== values.length)
      throw new VariantError("invalidSelection")
    return { labels: labels(group.labels), values, selected: index }
  })
  if (
    new Set(groups.map((group) => group.labels[locale])).size !==
      groups.length ||
    (groups.some((group) => group.selected !== null) &&
      groups.some((group) => group.selected === null))
  )
    throw new VariantError("invalidSelection")
  return { groups, locale: locale as string }
}

// Check a staged choice before adding it to the product form. Writes still
// enforce composition and publication rules in the product transaction.
export async function checkBlueprint(
  db: Db,
  locales: readonly string[],
  raw: unknown,
  itemId?: string
) {
  const { groups, locale } = await readBlueprint(db, locales, raw)
  if (itemId === undefined) return
  if (!isVariantId(itemId)) throw new VariantError("invalid")
  const named = groups.map((group) => group.labels[locale])
  const filter = { itemId, groupId: null }
  const matches = await optionRecords(db)
    .find(
      { ...filter, [`labels.${locale}`]: { $in: named } },
      { projection: { labels: 1 } }
    )
    .toArray()
  const existing = new Set(matches.map((group) => group.labels[locale]))
  if (existing.size !== matches.length)
    throw new VariantError("invalidSelection")
  if (
    !groups.some((group) => group.selected !== null) ||
    (await optionRecords(db).countDocuments(filter)) === existing.size
  )
    return
  // Older combinations retain the groups that defined them when created.
  const selections: Record<string, string> = {}
  for (const group of groups) {
    const stored = matches.find(
      (row) => row.labels[locale] === group.labels[locale]
    )
    const value = group.values[group.selected!]
    if (!stored || !value) throw new VariantError("incompleteCombination")
    const selected = await optionRecords(db).findOne(
      { itemId, groupId: stored._id, [`labels.${locale}`]: value[locale] },
      { projection: { _id: 1 } }
    )
    if (!selected) throw new VariantError("incompleteCombination")
    selections[stored._id] = selected._id
  }
  if (
    !(await variantRecords(db).findOne(
      { itemId, combinationKey: JSON.stringify(sortedSelections(selections)) },
      { projection: { _id: 1 } }
    ))
  )
    throw new VariantError("incompleteCombination")
}

// The admin entry point checks catalog read/write permissions before using the private library.
export async function saveBlueprint(
  db: Db,
  locales: readonly string[],
  raw: unknown
) {
  const { groups } = await readBlueprint(db, locales, raw)
  const id = createHash("sha256").update(JSON.stringify(groups)).digest("hex")
  await library(db).updateOne(
    { _id: id },
    { $setOnInsert: { groups } },
    { upsert: true }
  )
  return { id, groups }
}

export async function listBlueprints(db: Db, after: string | null) {
  if (after !== null && !/^[a-f0-9]{64}$/.test(after))
    throw new VariantError("invalid")
  const rows = await library(db)
    .find(after ? { _id: { $gt: after } } : {})
    .sort({ _id: 1 })
    .limit(VARIANT_LIMITS.pageSize + 1)
    .toArray()
  const items = rows
    .slice(0, VARIANT_LIMITS.pageSize)
    .map(({ _id, groups }) => ({ id: _id, groups }))
  return {
    items,
    next: rows.length > items.length ? items.at(-1)!.id : null,
  }
}

export async function applyBlueprint(
  db: Db,
  session: ClientSession,
  service: ReturnType<typeof createCommerceService>,
  locales: readonly string[],
  raw: unknown,
  itemId: string,
  status: ItemStatus,
  sku: string | null
) {
  if (!session.inTransaction()) throw new VariantError("invalid")
  const { groups, locale } = await readBlueprint(db, locales, raw, session)
  async function ensureOption(groupId: string | null, labels: Labels) {
    const matches = await optionRecords(db)
      .find(
        { itemId, groupId, [`labels.${locale}`]: labels[locale] },
        { session }
      )
      .limit(2)
      .toArray()
    if (matches.length > 1) throw new VariantError("invalidSelection")
    const current = matches[0]
    if (current) {
      const entries = Object.entries(labels)
      if (
        entries.some(
          ([key, name]) => current.labels[key] && current.labels[key] !== name
        )
      )
        throw new VariantError("invalidSelection")
      if (entries.some(([key]) => !current.labels[key])) {
        await service.saveOption(
          itemId,
          groupId,
          current._id,
          current.revision,
          { ...current.labels, ...labels },
          session
        )
      }
      return current._id
    }
    return (
      await service.saveOption(itemId, groupId, null, null, labels, session)
    ).id
  }
  const selections: Record<string, string> = {}
  for (const group of groups) {
    const id = await ensureOption(null, group.labels)
    for (const [index, labels] of group.values.entries()) {
      const valueId = await ensureOption(id, labels)
      if (index === group.selected) selections[id] = valueId
    }
  }
  if (!Object.keys(selections).length) return null
  // Selecting an existing combination again keeps its SKU and publication state.
  if (sku === null) {
    const previous = await variantRecords(db).findOne(
      { itemId, combinationKey: JSON.stringify(sortedSelections(selections)) },
      { session, projection: { _id: 1 } }
    )
    if (previous) return previous._id
  }
  return (
    await service.saveVariant(
      itemId,
      null,
      null,
      { status, sku, selections },
      session
    )
  ).id
}
