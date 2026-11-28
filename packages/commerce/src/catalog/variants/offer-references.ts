import { readPublicVariantDetails } from "./public.ts"
import "server-only"
import type { Db, ClientSession } from "mongodb"
import { offerRecords, skuRecords } from "./records.ts"
import { itemCategories } from "../items/records.ts"
import { categories } from "../categories/records.ts"
import { readDigitalFiles } from "../items/digital-file.ts"
import type { OfferMode } from "./contracts.ts"

export async function readCheckoutMerchandise<Line extends { itemId: string; variantId: string | null }>(
  db: Db, lines: readonly Line[], locale: string, session: ClientSession
) {
  const skuKeys = lines.map(({ itemId, variantId }) => variantId ? "variant:" + variantId : "item:" + itemId)
  const skus = await skuRecords(db).find({ _id: { $in: skuKeys } }, { session }).toArray()
  const links = await itemCategories(db).find({ itemId: { $in: lines.map(({ itemId }) => itemId) } }, { session }).sort({ categoryId: 1 }).toArray()
  const names = await categories(db).find({
    _id: { $in: links.map(({ categoryId }) => categoryId) }, status: "published",
  }, { session }).toArray()
  const skuById = new Map(skus.map((row) => [row._id, row.sku]))
  const nameById = new Map(names.map((row) => [row._id, (row.translations.en ?? row.translations[locale])?.name]))
  const categoryByItem = new Map<string, string>()
  for (const link of links) {
    const name = nameById.get(link.categoryId)
    if (name && !categoryByItem.has(link.itemId)) categoryByItem.set(link.itemId, name)
  }
  return lines.map((line, index) => {
    const sku = skuById.get(skuKeys[index]!)
    const category = categoryByItem.get(line.itemId)
    return { ...line, ...(sku && { sku }), ...(category && { category }) }
  })
}
export const offerPriceReferences = (db: Db) =>
  db.collection<{ _id: string; offerId: string; priceId: string }>(
    "offerPriceReferences"
  )
export async function lockPriceOffer(
  db: Db,
  id: string,
  session: ClientSession
) {
  if (
    !(
      await offerRecords(db).updateOne(
        { _id: id },
        { $inc: { referenceRevision: 1 } },
        { session }
      )
    ).matchedCount
  )
    return null
  const offer = await offerRecords(db).findOne({ _id: id }, { session })
  return offer
    ? {
        id: offer._id,
        itemId: offer.itemId,
        variantId: offer.variantId,
        labels: offer.labels,
      }
    : null
}
export async function publicPriceOfferIds(
  db: Db,
  ids: readonly string[],
  locale: string,
  session?: ClientSession
) {
  return (await cartOfferViews(db, ids, locale, session)).map((row) => row.id)
}
export async function priceOfferLabels(db: Db, ids: readonly string[]) {
  return offerRecords(db)
    .find({ _id: { $in: ids } }, { projection: { _id: 1, labels: 1 } })
    .toArray()
}

export async function cartOfferViews(
  db: Db,
  ids: readonly string[],
  locale: string,
  session?: ClientSession
) {
  const rows = await offerRecords(db)
    .aggregate<{
      _id: string
      itemId: string
      variantId: string | null
      labels: Record<string, string>
      mode: OfferMode
      item: { translations: Record<string, { name: string }> }
    }>(
      [
        {
          $match: {
            _id: { $in: ids },
            status: "published",
            [`labels.${locale}`]: { $type: "string" },
          },
        },
        {
          $lookup: {
            from: "catalogItems",
            localField: "itemId",
            foreignField: "_id",
            as: "item",
          },
        },
        { $unwind: "$item" },
        {
          $match: {
            "item.status": "published",
            [`item.translations.${locale}.name`]: { $type: "string" },
          },
        },
      ],
      { session }
    )
    .toArray()
  const variants = await readPublicVariantDetails(
    db,
    rows.flatMap((row) => (row.variantId ? [row.variantId] : [])),
    locale,
    session
  )
  const digital = await readDigitalFiles(db, rows.filter((row) => row.mode === "digital").map((row) => row.itemId), session)
  return rows.flatMap((row) => {
    const digitalFile = row.mode === "digital" ? digital.get(row.itemId) : undefined
    if (row.mode === "digital" && !digitalFile) return []
    const variant = row.variantId
      ? variants.find(
          (value) => value._id === row.variantId && value.itemId === row.itemId
        )
      : null
    if (row.variantId && !variant) return []
    const labels = new Map(
      variant?.options.map((value) => [value._id, value.labels[locale]!]) ?? []
    )
    return [
      {
        id: row._id,
        itemId: row.itemId,
        variantId: row.variantId,
        mode: row.mode,
        ...(digitalFile && { digitalFile }),
        name: row.labels[locale]!,
        productName: row.item.translations[locale]!.name,
        choices: variant
          ? Object.entries(variant.selections).map(([groupId, valueId]) => ({
              groupId,
              valueId,
              group: labels.get(groupId)!,
              value: labels.get(valueId)!,
            }))
          : [],
      },
    ]
  })
}
