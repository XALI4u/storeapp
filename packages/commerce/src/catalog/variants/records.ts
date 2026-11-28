import "server-only"
import type { Db, ClientSession } from "mongodb"
import type { OptionView, VariantView, OfferView } from "./contracts.ts"
type RecordOf<T extends { id: string }> = Omit<T, "id"> & {
  _id: string
  updatedAt: Date
  updatedBy: string
}
export type OptionRecord = RecordOf<OptionView> & { createdAt?: Date }
export type VariantRecord = RecordOf<VariantView> & { combinationKey: string }
export type OfferRecord = RecordOf<OfferView> & { referenceRevision?: number }
export const optionRecords = (db: Db) =>
  db.collection<OptionRecord>("catalogOptions")
export const variantRecords = (db: Db) =>
  db.collection<VariantRecord>("catalogVariants")
export const offerRecords = (db: Db) =>
  db.collection<OfferRecord>("physicalOffers")
export const skuRecords = (db: Db) =>
  db.collection<{
    _id: string
    itemId: string
    sku?: string
    revision?: number
  }>("catalogSkus")
export async function itemHasCommerceReferences(
  db: Db,
  itemId: string,
  session?: ClientSession
) {
  for (const collection of [
    optionRecords(db),
    variantRecords(db),
    offerRecords(db),
  ])
    if (
      await collection.findOne({ itemId }, { session, projection: { _id: 1 } })
    )
      return true
  return false
}

export const commerceState = (db: Db) =>
  db.collection<{ _id: string; ready: boolean }>("catalogCommerceState")
