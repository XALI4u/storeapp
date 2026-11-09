import { offerPriceReferences } from "./offer-references.ts"
import "server-only"
import type { Db } from "mongodb"
import {
  commerceState,
  optionRecords,
  variantRecords,
  offerRecords,
  skuRecords,
} from "./records.ts"
export async function initializeCommerce(db: Db) {
  const topology = await db.admin().command({ hello: 1 })
  if (!topology.setName && topology.msg !== "isdbgrid")
    throw new Error("DATABASE_TRANSACTIONS_REQUIRED")
  await optionRecords(db).createIndex(
    { itemId: 1, groupId: 1, _id: 1 },
    { name: "options_by_group" }
  )
  await variantRecords(db).createIndex(
    { itemId: 1, combinationKey: 1 },
    { unique: true, name: "variant_combination" }
  )
  await variantRecords(db).createIndex(
    { itemId: 1, status: 1, _id: 1 },
    { name: "public_variants" }
  )
  await offerRecords(db).createIndex(
    { itemId: 1, status: 1, _id: 1 },
    { name: "public_physical_offers" }
  )
  await offerRecords(db).createIndex(
    { variantId: 1 },
    { name: "offer_variant" }
  )
  await skuRecords(db).createIndex(
    { sku: 1 },
    {
      unique: true,
      name: "catalog_sku_unique",
      partialFilterExpression: { sku: { $type: "string" } },
    }
  )
  await skuRecords(db).createIndex({ itemId: 1 }, { name: "sku_item" })
  await offerPriceReferences(db).createIndex(
    { offerId: 1 },
    { name: "offer_price_references" }
  )
  await commerceState(db).updateOne(
    { _id: "structure" },
    { $setOnInsert: { ready: true } },
    { upsert: true }
  )
}
