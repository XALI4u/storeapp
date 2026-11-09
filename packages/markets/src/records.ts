import "server-only"
import type { Db } from "mongodb"
import type { MarketInput } from "./contracts.ts"
export type MarketRecord = MarketInput & {
  _id: string
  revision: number
  referenceRevision?: number
  updatedAt: Date
  updatedBy: string
}
export const marketRecords = (db: Db) => db.collection<MarketRecord>("markets")
export const marketState = (db: Db) =>
  db.collection<{
    _id: string
    revision: number
    revalidationPending: boolean
  }>("marketState")
export const marketPriceReferences = (db: Db) =>
  db.collection<{ _id: string; marketId: string; priceId: string }>(
    "marketPriceReferences"
  )
