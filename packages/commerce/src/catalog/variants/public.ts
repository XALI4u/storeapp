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
import { digitalOfferStages } from "./offer-filter.ts"
import {
  VARIANT_LIMITS,
  VariantError,
  type PublicConfiguration,
  type PublicOffer,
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
          { $set: { optionOrder: { $ifNull: ["$createdAt", "$updatedAt"] } } },
          { $sort: { optionOrder: 1, _id: 1 } },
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
    choices: row.options
      .filter((option) => option.groupId === null)
      .map(({ _id: group }) => ({
        groupId: group,
        valueId: row.selections[group]!,
        group: labels.get(group)!,
        value: labels.get(row.selections[group]!)!,
      })),
  }
}
async function readNextChoices(
  db: Db,
  itemId: string,
  locale: string,
  mode: "digital" | undefined,
  path: PublicConfiguration["choices"],
  after: string | null
) {
  const prefix = Object.fromEntries(
    path.map((choice) => [`selections.${choice.groupId}`, choice.valueId])
  )
  const rows = await variantRecords(db)
    .aggregate<{
      _id: string
      groupId: string
      group: string
      value: string
      shortest: { length: number; id: string }
    }>([
      { $match: { itemId, status: "published", ...prefix } },
      ...eligible(locale),
      ...(mode ? digitalOfferStages(db, locale, "variant") : []),
      {
        $set: {
          groups: {
            $filter: {
              input: "$options",
              as: "option",
              cond: { $eq: ["$$option.groupId", null] },
            },
          },
        },
      },
      ...(path.length
        ? [
            {
              $match: {
                $expr: {
                  $eq: [
                    { $slice: ["$groups._id", path.length] },
                    path.map((choice) => choice.groupId),
                  ],
                },
              },
            },
          ]
        : []),
      { $set: { nextGroup: { $arrayElemAt: ["$groups", path.length] } } },
      { $match: { "nextGroup._id": { $exists: true } } },
      {
        $set: {
          nextValue: {
            $arrayElemAt: [
              {
                $filter: {
                  input: "$options",
                  as: "option",
                  cond: { $eq: ["$$option.groupId", "$nextGroup._id"] },
                },
              },
              0,
            ],
          },
        },
      },
      ...(after ? [{ $match: { "nextValue._id": { $gt: after } } }] : []),
      {
        $group: {
          _id: "$nextValue._id",
          groupId: { $first: "$nextGroup._id" },
          group: { $first: `$nextGroup.labels.${locale}` },
          value: { $first: `$nextValue.labels.${locale}` },
          shortest: { $min: { length: { $size: "$groups" }, id: "$_id" } },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: VARIANT_LIMITS.pageSize + 1 },
    ])
    .toArray()
  const choices = rows.slice(0, VARIANT_LIMITS.pageSize).map((row) => ({
    groupId: row.groupId,
    group: row.group,
    valueId: row._id,
    value: row.value,
    token:
      row.shortest.length === path.length + 1
        ? row.shortest.id
        : `${row.shortest.id}.${path.length + 1}`,
  }))
  return {
    choices,
    next: rows.length > choices.length ? choices.at(-1)!.valueId : null,
  }
}

// A UUID is a completed selection. UUID.depth identifies only a prefix of that
// public variant. The representative never supplies an offer for a partial choice.
export function parseVariantSelection(token: string | null) {
  if (!token) return { id: null, depth: null }
  const [id, depth, extra] = token.split(".")
  if (
    !isVariantId(id) ||
    extra !== undefined ||
    (depth !== undefined &&
      (!/^[1-9]\d*$/.test(depth) || !Number.isSafeInteger(Number(depth))))
  )
    throw new VariantError("invalidSelection")
  return { id, depth: depth === undefined ? null : Number(depth) }
}

export async function readPublicCommerce(
  db: Db,
  itemId: string,
  locale: string,
  locales: readonly string[],
  query: {
    preloadOffers?: boolean
    variant: string | null
    variantsAfter: string | null
    offersAfter: string | null
    offerMode?: "digital"
  }
) {
  validateId(itemId)
  const selection = parseVariantSelection(query.variant)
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
      ...(query.offerMode === "digital"
        ? digitalOfferStages(db, locale, "variant")
        : []),
      { $limit: VARIANT_LIMITS.pageSize + 1 },
    ])
    .toArray()
  const variants = rows
    .slice(0, VARIANT_LIMITS.pageSize)
    .map((row) => view(row, locale))
  let selected: PublicConfiguration | null = null
  let path: PublicConfiguration["choices"] = []
  if (selection.id) {
    const [row] = await variantRecords(db)
      .aggregate<Resolved>([
        { $match: { _id: selection.id, itemId, status: "published" } },
        ...eligible(locale),
        ...(query.offerMode === "digital"
          ? digitalOfferStages(db, locale, "variant")
          : []),
        { $limit: 1 },
      ])
      .toArray()
    if (!row) throw new VariantError("invalidSelection")
    const configuration = view(row, locale)
    if (
      selection.depth !== null &&
      selection.depth >= configuration.choices.length
    )
      throw new VariantError("invalidSelection")
    path = configuration.choices.slice(
      0,
      selection.depth ?? configuration.choices.length
    )
    if (selection.depth === null) selected = configuration
  }
  const picker = await readNextChoices(
    db,
    itemId,
    locale,
    query.offerMode,
    path,
    query.variantsAfter
  )
  const offers =
    selection.depth !== null
      ? []
      : await offerRecords(db)
          .find({
            itemId,
            status: "published",
            variantId: query.variant,
            ...(query.offerMode === "digital" ? { mode: "digital" } : {}),
            [`labels.${locale}`]: { $type: "string" },
            ...(query.offersAfter ? { _id: { $gt: query.offersAfter } } : {}),
          })
          .sort({ _id: 1 })
          .limit(VARIANT_LIMITS.pageSize + 1)
          .toArray()
  const publicOffers: PublicOffer[] = offers
    .slice(0, VARIANT_LIMITS.pageSize)
    .map((row) => ({
      id: row._id,
      variantId: row.variantId,
      name: row.labels[locale]!,
      mode: row.mode,
    }))
  let optionOffers: PublicOffer[] | undefined
  if (
    query.preloadOffers &&
    variants.length &&
    rows.length <= VARIANT_LIMITS.pageSize &&
    !query.variantsAfter &&
    !query.offersAfter
  ) {
    const all = await offerRecords(db)
      .find({
        itemId,
        status: "published",
        variantId: { $in: [null, ...variants.map((row) => row.id)] },
        ...(query.offerMode === "digital" ? { mode: "digital" } : {}),
        [`labels.${locale}`]: { $type: "string" },
      })
      .sort({ _id: 1 })
      .limit(VARIANT_LIMITS.pageSize + 1)
      .toArray()
    if (all.length <= VARIANT_LIMITS.pageSize)
      optionOffers = all.map((row) => ({
        id: row._id,
        variantId: row.variantId,
        name: row.labels[locale]!,
        mode: row.mode,
      }))
  }
  return {
    variants,
    optionOffers,
    picker: {
      ...picker,
      previousSteps:
        query.preloadOffers && !optionOffers
          ? await Promise.all(
              path.map((_, index) =>
                readNextChoices(
                  db,
                  itemId,
                  locale,
                  query.offerMode,
                  path.slice(0, index),
                  null
                )
              )
            )
          : undefined,
      chosen: path.map((choice, index) => ({
        ...choice,
        before: index ? `${selection.id}.${index}` : null,
      })),
      token: query.variant,
    },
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
