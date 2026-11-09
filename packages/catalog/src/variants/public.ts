import "server-only"
import type { Db, ClientSession } from "mongodb"
import { items } from "../items/records.ts"
import {
  variantRecords,
  offerRecords,
  type VariantRecord,
  type OptionRecord,
} from "./records.ts"
import { isVariantId } from "./validation.ts"
import {
  VARIANT_LIMITS,
  VariantError,
  type PublicConfiguration,
  type PublicPhysicalOffer,
} from "./contracts.ts"
function validateId(value: string | null) {
  if (value !== null && !isVariantId(value)) throw new VariantError("invalid")
}
function eligible(locale: string) {
  return [
    { $set: { pairs: { $objectToArray: "$selections" } } },
    {
      $set: {
        optionIds: {
          $concatArrays: [
            { $map: { input: "$pairs", as: "pair", in: "$$pair.k" } },
            { $map: { input: "$pairs", as: "pair", in: "$$pair.v" } },
          ],
        },
      },
    },
    {
      $lookup: {
        from: "catalogOptions",
        let: { ids: "$optionIds", item: "$itemId" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $in: ["$_id", "$$ids"] },
                  { $eq: ["$itemId", "$$item"] },
                ],
              },
              [`labels.${locale}`]: { $type: "string" },
            },
          },
        ],
        as: "options",
      },
    },
    {
      $match: {
        $expr: {
          $eq: [{ $size: "$options" }, { $multiply: [{ $size: "$pairs" }, 2] }],
        },
      },
    },
  ]
}
type Resolved = VariantRecord & { options: OptionRecord[] }
function view(row: Resolved, locale: string): PublicConfiguration {
  const labels = new Map(
    row.options.map((option) => [option._id, option.labels[locale]!])
  )
  return {
    id: row._id,
    choices: Object.entries(row.selections).map(([group, value]) => ({
      groupId: group,
      valueId: value,
      group: labels.get(group)!,
      value: labels.get(value)!,
    })),
  }
}
export async function readPublicCommerce(
  db: Db,
  itemId: string,
  locale: string,
  locales: readonly string[],
  query: {
    variant: string | null
    variantsAfter: string | null
    offersAfter: string | null
  }
) {
  validateId(itemId)
  validateId(query.variant)
  validateId(query.variantsAfter)
  validateId(query.offersAfter)
  if (!locales.includes(locale)) throw new VariantError("invalid")
  const item = await items(db).findOne(
    {
      _id: itemId,
      status: "published",
      [`translations.${locale}.slug`]: { $type: "string" },
    },
    { projection: { _id: 1 } }
  )
  if (!item) return null
  const rows = await variantRecords(db)
    .aggregate<Resolved>([
      {
        $match: {
          itemId,
          status: "published",
          ...(query.variantsAfter ? { _id: { $gt: query.variantsAfter } } : {}),
        },
      },
      { $sort: { _id: 1 } },
      ...eligible(locale),
      { $limit: VARIANT_LIMITS.pageSize + 1 },
    ])
    .toArray()
  const variants = rows
    .slice(0, VARIANT_LIMITS.pageSize)
    .map((row) => view(row, locale))
  let selected: PublicConfiguration | null = null
  if (query.variant) {
    const [row] = await variantRecords(db)
      .aggregate<Resolved>([
        { $match: { _id: query.variant, itemId, status: "published" } },
        ...eligible(locale),
        { $limit: 1 },
      ])
      .toArray()
    if (!row) throw new VariantError("invalidSelection")
    selected = view(row, locale)
  }
  const offers = await offerRecords(db)
    .find({
      itemId,
      status: "published",
      variantId: query.variant,
      [`labels.${locale}`]: { $type: "string" },
      ...(query.offersAfter ? { _id: { $gt: query.offersAfter } } : {}),
    })
    .sort({ _id: 1 })
    .limit(VARIANT_LIMITS.pageSize + 1)
    .toArray()
  const publicOffers: PublicPhysicalOffer[] = offers
    .slice(0, VARIANT_LIMITS.pageSize)
    .map((row) => ({
      id: row._id,
      variantId: row.variantId,
      name: row.labels[locale]!,
      mode: row.mode,
    }))
  return {
    variants,
    selected,
    offers: publicOffers,
    variantsNext:
      rows.length > VARIANT_LIMITS.pageSize ? variants.at(-1)!.id : null,
    offersNext:
      offers.length > VARIANT_LIMITS.pageSize ? publicOffers.at(-1)!.id : null,
  }
}

export async function readPublicVariantDetails(
  db: Db,
  ids: readonly string[],
  locale: string,
  session?: ClientSession
) {
  return variantRecords(db)
    .aggregate<Resolved>(
      [
        { $match: { _id: { $in: ids }, status: "published" } },
        ...eligible(locale),
      ],
      { session }
    )
    .toArray()
}
