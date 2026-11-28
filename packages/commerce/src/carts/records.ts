import type { CartLineView } from "./contracts.ts"
import type { Money } from "@workspace/commerce/money"
import "server-only"
import type { Db } from "mongodb"
export type CartRecord = {
  _id: string
  userId: string
  revision: number
  referenceRevision?: number
  marketId: string | null
  currency: string | null
  updatedAt: Date
}
export type CartLineRecord = {
  _id: string
  cartId: string
  offerId: string
  quantity: number
}
export const cartRecords = (db: Db) => db.collection<CartRecord>("carts")
export const cartLines = (db: Db) => db.collection<CartLineRecord>("cartLines")
export const cartOperations = (db: Db) =>
  db.collection<{
    _id: string
    cartId: string
    operationId: string
    fingerprint: string
  }>("cartOperations")
export const cartState = (db: Db) =>
  db.collection<{ _id: string; ready: boolean }>("cartState")

export const simulatedOrders = (db: Db) =>
  db.collection<{
    _id: string
    reference: string
    userId: string
    marketId: string
    destination: string
    lines: CartLineView[]
    subtotal: Money
    payment: "simulated"
    shipping: "simulated"
    createdAt: Date
  }>("simulatedOrders")
