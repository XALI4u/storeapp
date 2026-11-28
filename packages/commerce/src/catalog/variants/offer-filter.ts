import "server-only"

import type { Db } from "mongodb"
import { offerRecords, variantRecords } from "./records.ts"

/** Match before the page limit; never return offer or file metadata from the lookup. */
export function digitalOfferStages(
  db: Db,
  locale: string,
  scope: "item" | "variant"
) {
  return [
    {
      $lookup: {
        from: offerRecords(db).collectionName,
        localField: "_id",
        foreignField: scope === "item" ? "itemId" : "variantId",
        as: "digitalOffers",
        pipeline: [
          {
            $match: {
              mode: "digital",
              status: "published",
              [`labels.${locale}`]: { $type: "string" },
            },
          },
          ...(scope === "item"
            ? [
                {
                  $lookup: {
                    from: variantRecords(db).collectionName,
                    localField: "variantId",
                    foreignField: "_id",
                    as: "publishedVariant",
                    pipeline: [
                      { $match: { status: "published" } },
                      { $project: { _id: 1 } },
                    ],
                  },
                },
                {
                  $match: {
                    $or: [
                      { variantId: null },
                      { "publishedVariant.0": { $exists: true } },
                    ],
                  },
                },
              ]
            : []),
          { $limit: 1 },
          { $project: { _id: 1 } },
        ],
      },
    },
    { $match: { "digitalOffers.0": { $exists: true } } },
    { $unset: "digitalOffers" },
  ]
}
