import "server-only"
import { createHash } from "node:crypto"
import { MongoServerError, type Db, type MongoClient } from "mongodb"
import { createInventoryOperations } from "@workspace/inventory/server"
import { readStockHoldWindow } from "@workspace/inventory/config"
import { moneyFromMinor, type Money } from "@workspace/money"
import { verifyPayment, type PaymentObservation } from "@workspace/payments"

type Line = {
  offerId: string
  itemId: string
  variantId: string | null
  name: string
  mode: "ready" | "made-to-order"
  quantity: number
  unitPrice: Money
}
type Snapshot = {
  marketId: string
  lines: readonly Line[]
  shipping: {
    provider: string
    optionId: string
    amount: Money
    destination: string
  }
  taxAdjustment: Money
  total: Money
}
type OrderStatus =
  | "awaiting-payment"
  | "payment-failed"
  | "expired"
  | "paid"
  | "needs-settlement"
type Order = {
  _id: string
  accountId: string
  fingerprint: string
  snapshot: Snapshot
  provider: string
  paymentReference?: string
  holdUntil: Date | null
  createdAt: Date
  status: OrderStatus
  capturedAt?: Date
  fulfillment?: {
    offerId: string
    status: "awaiting-preparation" | "ready-for-shipment"
  }[]
}

function orderRecords(db: Db) {
  return db.collection<Order>("orders")
}

export async function initializeOrders(db: Db) {
  const orders = orderRecords(db)
  await orders.createIndex(
    { provider: 1, paymentReference: 1 },
    {
      unique: true,
      partialFilterExpression: { paymentReference: { $exists: true } },
      name: "order_payment_reference",
    }
  )
  await orders.createIndex(
    { status: 1, holdUntil: 1, _id: 1 },
    { name: "order_due_holds" }
  )
  await orders.createIndex(
    { status: 1, _id: 1 },
    { name: "order_settlement_queue" }
  )
}

function fingerprint(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex")
}

function validateSnapshot(input: Snapshot): Snapshot {
  const total = moneyFromMinor(
    input.total.minor,
    input.total.currency,
    input.total.scale
  )
  const money = (amount: Money) =>
    moneyFromMinor(
      amount.minor,
      total.currency,
      amount.currency === total.currency ? amount.scale : -1
    )
  if (
    !input.marketId ||
    !input.lines.length ||
    !input.shipping.provider ||
    !input.shipping.optionId ||
    !input.shipping.destination.trim() ||
    total.minor === "0"
  )
    throw new Error("INVALID_ORDER_SNAPSHOT")
  const lines = input.lines
    .map((line) => {
      if (
        !line.offerId ||
        !line.itemId ||
        !line.name.trim() ||
        !Number.isSafeInteger(line.quantity) ||
        line.quantity < 1 ||
        (line.mode !== "ready" && line.mode !== "made-to-order")
      )
        throw new Error("INVALID_ORDER_SNAPSHOT")
      return {
        offerId: line.offerId,
        itemId: line.itemId,
        variantId: line.variantId,
        name: line.name,
        mode: line.mode,
        quantity: line.quantity,
        unitPrice: money(line.unitPrice),
      }
    })
    .sort((a, b) =>
      a.offerId < b.offerId ? -1 : Number(a.offerId > b.offerId)
    )
  if (new Set(lines.map(({ offerId }) => offerId)).size !== lines.length)
    throw new Error("INVALID_ORDER_SNAPSHOT")
  const shipping = {
    provider: input.shipping.provider,
    optionId: input.shipping.optionId,
    amount: money(input.shipping.amount),
    destination: input.shipping.destination,
  }
  const taxAdjustment = money(input.taxAdjustment)
  const subtotal = lines.reduce(
    (sum, row) => sum + BigInt(row.unitPrice.minor) * BigInt(row.quantity),
    0n
  )
  if (
    subtotal + BigInt(shipping.amount.minor) + BigInt(taxAdjustment.minor) !==
    BigInt(total.minor)
  )
    throw new Error("INVALID_ORDER_TOTAL")
  return { marketId: input.marketId, lines, shipping, taxAdjustment, total }
}

export function createOrderService({
  db,
  client,
  env,
  clock = () => new Date(),
}: {
  db: Db
  client: MongoClient
  env: Readonly<Record<string, string | undefined>>
  clock?: () => Date
}) {
  const orders = orderRecords(db)
  const inventory = createInventoryOperations(db)
  const holdWindow = readStockHoldWindow(env)

  return {
    // The caller supplies a finalized snapshot from trusted checkout services.
    async start(
      accountId: string,
      operationId: string,
      provider: string,
      input: Snapshot
    ) {
      if (!accountId || !operationId || !provider)
        throw new Error("INVALID_ORDER_IDENTITY")
      const snapshot = validateSnapshot(input)
      const _id = fingerprint([accountId, operationId])
      const request = fingerprint([provider, snapshot])
      const replay = (existing: Order) => {
        if (existing.fingerprint !== request)
          throw new Error("ORDER_OPERATION_CONFLICT")
        return existing
      }
      const ready = snapshot.lines
        .filter((line) => line.mode === "ready")
        .map((line) => ({
          subject: { itemId: line.itemId, variantId: line.variantId },
          quantity: line.quantity,
        }))

      try {
        return await client.withSession((session) =>
          session.withTransaction(async () => {
            const existing = await orders.findOne({ _id }, { session })
            if (existing) return replay(existing)
            const now = clock()
            const holdUntil = ready.length
              ? new Date(now.getTime() + holdWindow)
              : null
            const order: Order = {
              _id,
              accountId,
              fingerprint: request,
              provider,
              snapshot,
              holdUntil,
              createdAt: now,
              status: "awaiting-payment",
            }
            await orders.insertOne(order, { session })
            if (holdUntil)
              await inventory.reserve(session, _id, ready, holdUntil, now)
            return order
          })
        )
      } catch (error) {
        if (error instanceof MongoServerError && error.code === 11000) {
          const existing = await orders.findOne({ _id })
          if (existing) return replay(existing)
        }
        throw error
      }
    },
    async bindPayment(id: string, reference: string) {
      if (!reference) throw new Error("INVALID_PAYMENT_REFERENCE")
      const result = await orders.updateOne(
        {
          _id: id,
          $or: [
            { paymentReference: reference },
            { paymentReference: { $exists: false } },
          ],
        },
        { $set: { paymentReference: reference } }
      )
      if (!result.matchedCount) throw new Error("ORDER_PAYMENT_CONFLICT")
    },
    async applyPayment(observed: PaymentObservation) {
      return client.withSession((session) =>
        session.withTransaction(async () => {
          const order = await orders.findOne(
            {
              provider: observed.provider,
              paymentReference: observed.reference,
            },
            { session }
          )
          if (!order || !order.paymentReference)
            throw new Error("ORDER_PAYMENT_NOT_FOUND")
          const payment = verifyPayment(
            {
              provider: order.provider,
              reference: order.paymentReference,
              amount: order.snapshot.total,
            },
            observed
          )
          if (order.status === "paid" || order.status === "needs-settlement")
            return order.status
          const now = clock()
          if (payment === "captured") {
            const late =
              order.status !== "awaiting-payment" ||
              (order.holdUntil !== null && order.holdUntil <= now)
            if (order.holdUntil && order.status === "awaiting-payment")
              await inventory.settle(
                session,
                order._id,
                late ? "expired" : "paid",
                now
              )
            const status = late ? "needs-settlement" : "paid"
            const fulfillment = late
              ? []
              : order.snapshot.lines.map(({ offerId, mode }) => ({
                  offerId,
                  status:
                    mode === "made-to-order"
                      ? ("awaiting-preparation" as const)
                      : ("ready-for-shipment" as const),
                }))
            await orders.updateOne(
              { _id: order._id },
              { $set: { status, capturedAt: now, fulfillment } },
              { session }
            )
            return status
          }
          if (payment === "failed" && order.status === "awaiting-payment") {
            if (order.holdUntil)
              await inventory.settle(session, order._id, "failed", now)
            await orders.updateOne(
              { _id: order._id },
              { $set: { status: "payment-failed" } },
              { session }
            )
            return "payment-failed"
          }
          return order.status
        })
      )
    },
    async expireDueHolds(limit: number) {
      if (!Number.isSafeInteger(limit) || limit < 1)
        throw new Error("INVALID_ORDER_LIMIT")
      const now = clock()
      const due = await orders
        .find(
          { status: "awaiting-payment", holdUntil: { $lte: now } },
          { projection: { _id: 1 } }
        )
        .sort({ holdUntil: 1, _id: 1 })
        .limit(limit)
        .toArray()
      for (const { _id } of due) {
        await client.withSession((session) =>
          session.withTransaction(async () => {
            const expired = await orders.updateOne(
              { _id, status: "awaiting-payment", holdUntil: { $lte: now } },
              { $set: { status: "expired" } },
              { session }
            )
            if (expired.matchedCount)
              await inventory.settle(session, _id, "expired", now)
          })
        )
      }
    },
  }
}

// A bounded projection for the authorized merchant settlement queue.
const SETTLEMENT_PAGE_SIZE = 20

export async function listOrdersNeedingSettlement(db: Db, after?: string) {
  if (after !== undefined && !/^[0-9a-f]{64}$/.test(after))
    throw new Error("INVALID_ORDER_CURSOR")
  const records = await orderRecords(db)
    .find(
      { status: "needs-settlement", ...(after ? { _id: { $gt: after } } : {}) },
      {
        projection: {
          "snapshot.total": 1,
          provider: 1,
          paymentReference: 1,
          capturedAt: 1,
        },
      }
    )
    .sort({ _id: 1 })
    .limit(SETTLEMENT_PAGE_SIZE + 1)
    .toArray()
  const rows = records.slice(0, SETTLEMENT_PAGE_SIZE)
  return {
    items: rows.map((row) => ({
      id: row._id,
      provider: row.provider,
      paymentReference: row.paymentReference,
      total: row.snapshot.total,
      capturedAt: row.capturedAt,
    })),
    next: records.length > SETTLEMENT_PAGE_SIZE ? rows.at(-1)!._id : null,
  }
}
