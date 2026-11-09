import "server-only"
import type { Db } from "mongodb"
import { marketRecords, marketState, marketPriceReferences } from "./records.ts"
export async function initializeMarkets(db: Db) {
  const topology = await db.admin().command({ hello: 1 })
  if (!topology.setName && topology.msg !== "isdbgrid")
    throw new Error("DATABASE_TRANSACTIONS_REQUIRED")
  await marketRecords(db).createIndex(
    { country: 1 },
    {
      unique: true,
      name: "active_market_country",
      partialFilterExpression: { enabled: true },
    }
  )
  await marketRecords(db).createIndex(
    { enabled: 1, _id: 1 },
    { name: "public_markets" }
  )
  await marketPriceReferences(db).createIndex(
    { marketId: 1 },
    { name: "market_price_references" }
  )
  await marketState(db).updateOne(
    { _id: "markets" },
    { $setOnInsert: { revision: 0, revalidationPending: false } },
    { upsert: true }
  )
}
