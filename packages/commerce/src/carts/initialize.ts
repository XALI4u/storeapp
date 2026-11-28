import "server-only"
import type { Db } from "mongodb"
import {
  cartRecords,
  cartLines,
  cartOperations,
  cartState,
  simulatedOrders,
} from "./records.ts"
export async function initializeCarts(db: Db) {
  const topology = await db.admin().command({ hello: 1 })
  if (!topology.setName && topology.msg !== "isdbgrid")
    throw new Error("DATABASE_TRANSACTIONS_REQUIRED")
  await cartRecords(db).createIndex(
    { userId: 1 },
    { unique: true, name: "account_cart" }
  )
  await cartLines(db).createIndex(
    { cartId: 1, offerId: 1 },
    { unique: true, name: "cart_offer" }
  )
  await cartLines(db).createIndex(
    { cartId: 1, _id: 1 },
    { name: "cart_line_pages" }
  )
  await cartOperations(db).createIndex(
    { cartId: 1, operationId: 1 },
    { unique: true, name: "cart_operation" }
  )
  await simulatedOrders(db).createIndex(
    { createdAt: -1, reference: -1 },
    { name: "simulated_orders_latest" }
  )
  await cartState(db).updateOne(
    { _id: "carts" },
    { $setOnInsert: { ready: true } },
    { upsert: true }
  )
}
