import "server-only"
import type { Db } from "mongodb"
import { priceRecords, priceState } from "./records.ts"
export async function initializePricing(db: Db) {
  const topology = await db.admin().command({ hello: 1 })
  if (!topology.setName && topology.msg !== "isdbgrid")
    throw new Error("DATABASE_TRANSACTIONS_REQUIRED")
  await priceRecords(db).createIndex(
    { offerId: 1, marketId: 1, currency: 1 },
    { unique: true, name: "offer_market_currency" }
  )
  await priceRecords(db).createIndex(
    { marketId: 1, currency: 1, enabled: 1, offerId: 1 },
    { name: "public_prices" }
  )
  await priceState(db).updateOne(
    { _id: "prices" },
    { $setOnInsert: { revision: 0, revalidationPending: false } },
    { upsert: true }
  )
}
