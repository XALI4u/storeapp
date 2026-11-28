import "server-only"

import type { ClientSession, Db } from "mongodb"
import { cartLines, cartRecords } from "./records.ts"

export async function settleCheckoutCart(
  db: Db,
  session: ClientSession,
  cart: { id: string; revision: number; accountId: string },
  now: Date,
  paid: boolean
) {
  if (!session.inTransaction()) throw new Error("TRANSACTION_REQUIRED")
  const updated = await cartRecords(db).updateOne(
    { _id: cart.id, userId: cart.accountId, revision: cart.revision },
    { $inc: { revision: 1 }, $set: { updatedAt: now } },
    { session }
  )
  if (paid && updated.matchedCount)
    await cartLines(db).deleteMany({ cartId: cart.id }, { session })
}
