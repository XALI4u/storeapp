import { readPublicVariantDetails } from "./public.ts"
import "server-only"
import type { Db, ClientSession } from "mongodb"
import { offerRecords } from "./records.ts"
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
  return rows.flatMap((row) => {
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
