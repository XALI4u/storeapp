import "server-only"
import type { Money } from "../money/contracts.ts"
import type { StorePricingSettings } from "./contracts.ts"
import type { Db } from "mongodb"
export type PriceRecord = Money & {
  _id: string
  offerId: string
  marketId: string
  enabled: boolean
  revision: number
  updatedAt: Date
  updatedBy: string
}
export const priceRecords = (db: Db) =>
  db.collection<PriceRecord>("offerPrices")
export const priceState = (db: Db) =>
  db.collection<{
    _id: string
    revision: number
    revalidationPending: boolean
    settings?: StorePricingSettings
  }>("priceState")
