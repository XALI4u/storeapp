import "server-only"
import { MongoServerError, type ClientSession, type Db } from "mongodb"

type Subject = { itemId: string; variantId: string | null }
type Stock = Subject & {
  _id: string
  onHand: number
  reserved: number
  revision: number
}
type Line = { subject: Subject; quantity: number }
type HoldState = "held" | "consumed" | "released"
type Settlement = "paid" | "failed" | "expired"
type Reservation = {
  _id: string
  expiresAt: Date
  lines: { stockId: string; quantity: number }[]
  state: HoldState
  outcome?: Settlement
}
type InventoryCode =
  | "invalid"
  | "conflict"
  | "unavailable"
  | "expired"
  | "transactionRequired"
  | "inconsistent"

export class InventoryError extends Error {
  readonly code: InventoryCode

  constructor(code: InventoryCode) {
    super(code)
    this.name = "InventoryError"
    this.code = code
  }
}

function stockKey({ itemId, variantId }: Subject) {
  if (
    typeof itemId !== "string" ||
    !itemId ||
    (variantId !== null && (typeof variantId !== "string" || !variantId))
  )
    throw new InventoryError("invalid")
  return JSON.stringify([itemId, variantId])
}

function assertQuantity(quantity: number, minimum: number) {
  if (!Number.isSafeInteger(quantity) || quantity < minimum)
    throw new InventoryError("invalid")
}

function assertClock(time: Date) {
  if (!(time instanceof Date) || !Number.isFinite(time.getTime()))
    throw new InventoryError("invalid")
}

function assertTransaction(session: ClientSession) {
  if (!session.inTransaction()) throw new InventoryError("transactionRequired")
}

function stockRecords(db: Db) {
  return db.collection<Stock>("inventoryStock")
}

function reservationRecords(db: Db) {
  return db.collection<Reservation>("inventoryReservations")
}

export async function initializeInventory(db: Db) {
  const topology = await db.admin().command({ hello: 1 })
  if (!topology.setName && topology.msg !== "isdbgrid")
    throw new Error("DATABASE_TRANSACTIONS_REQUIRED")
  await reservationRecords(db).createIndex(
    { state: 1, expiresAt: 1, _id: 1 },
    { name: "inventory_due_reservations" }
  )
}

export function createInventoryOperations(db: Db) {
  const stock = stockRecords(db)
  const reservations = reservationRecords(db)

  // The caller owns authorization and keeps failures outside the transaction callback.
  async function reserve(
    session: ClientSession,
    attemptId: string,
    requested: readonly Line[],
    expiresAt: Date,
    now: Date
  ) {
    assertTransaction(session)
    assertClock(now)
    assertClock(expiresAt)
    if (typeof attemptId !== "string" || !attemptId || !requested.length)
      throw new InventoryError("invalid")

    const quantities = new Map<string, number>()
    for (const { subject, quantity } of requested) {
      assertQuantity(quantity, 1)
      const key = stockKey(subject)
      const total = (quantities.get(key) ?? 0) + quantity
      assertQuantity(total, 1)
      quantities.set(key, total)
    }
    const lines = [...quantities]
      .sort(([left], [right]) => (left === right ? 0 : left < right ? -1 : 1))
      .map(([stockId, quantity]) => ({ stockId, quantity }))
    const existing = await reservations.findOne({ _id: attemptId }, { session })
    if (existing) {
      const sameLines =
        existing.lines.length === lines.length &&
        existing.lines.every(
          (line, index) =>
            line.stockId === lines[index]?.stockId &&
            line.quantity === lines[index]?.quantity
        )
      if (!sameLines || existing.expiresAt.getTime() !== expiresAt.getTime())
        throw new InventoryError("conflict")
      if (existing.state === "held" && existing.expiresAt <= now)
        throw new InventoryError("expired")
      return existing.state
    }

    if (expiresAt <= now) throw new InventoryError("expired")
    for (const { stockId, quantity } of lines) {
      const updated = await stock.updateOne(
        {
          _id: stockId,
          $expr: { $gte: [{ $subtract: ["$onHand", "$reserved"] }, quantity] },
        },
        { $inc: { reserved: quantity, revision: 1 } },
        { session }
      )
      if (!updated.matchedCount) throw new InventoryError("unavailable")
    }
    await reservations.insertOne(
      { _id: attemptId, expiresAt, lines, state: "held" },
      { session }
    )
    return "held" as const
  }

  async function settle(
    session: ClientSession,
    attemptId: string,
    outcome: Settlement,
    now: Date
  ) {
    assertTransaction(session)
    assertClock(now)
    if (
      typeof attemptId !== "string" ||
      !attemptId ||
      (outcome !== "paid" && outcome !== "failed" && outcome !== "expired")
    )
      throw new InventoryError("invalid")
    const reservation = await reservations.findOne(
      { _id: attemptId },
      { session }
    )
    if (!reservation) throw new InventoryError("conflict")
    if (reservation.state === "consumed" && outcome === "paid")
      return reservation.state
    if (reservation.state === "released" && outcome !== "paid")
      return reservation.state
    if (reservation.state !== "held") throw new InventoryError("conflict")
    if (outcome === "paid" && reservation.expiresAt <= now)
      throw new InventoryError("expired")
    if (outcome === "expired" && reservation.expiresAt > now)
      throw new InventoryError("conflict")

    const state = outcome === "paid" ? "consumed" : "released"
    const closed = await reservations.updateOne(
      { _id: attemptId, state: "held" },
      { $set: { state, outcome } },
      { session }
    )
    if (!closed.matchedCount) throw new InventoryError("conflict")
    for (const { stockId, quantity } of reservation.lines) {
      const updated = await stock.updateOne(
        {
          _id: stockId,
          reserved: { $gte: quantity },
          onHand: { $gte: quantity },
        },
        {
          $inc: {
            onHand: state === "consumed" ? -quantity : 0,
            reserved: -quantity,
            revision: 1,
          },
        },
        { session }
      )
      if (!updated.matchedCount) throw new InventoryError("inconsistent")
    }
    return state
  }

  return {
    reserve,
    settle,
    async hasActiveHold(attemptId: string, now: Date) {
      assertClock(now)
      return Boolean(await reservations.findOne(
        { _id: attemptId, state: "held", expiresAt: { $gt: now } },
        { projection: { _id: 1 } }
      ))
    },
    async readStock(subject: Subject) {
      return stock.findOne({ _id: stockKey(subject) })
    },
    async setOnHand(
      subject: Subject,
      onHand: number,
      expectedRevision: number | null,
      session?: ClientSession
    ) {
      const _id = stockKey(subject)
      assertQuantity(onHand, 0)
      if (expectedRevision === null) {
        try {
          await stock.insertOne({
            _id,
            itemId: subject.itemId,
            variantId: subject.variantId,
            onHand,
            reserved: 0,
            revision: 0,
          }, { session })
        } catch (error) {
          if (error instanceof MongoServerError && error.code === 11000)
            throw new InventoryError("conflict")
          throw error
        }
        return
      }
      assertQuantity(expectedRevision, 0)
      const updated = await stock.updateOne(
        { _id, revision: expectedRevision, reserved: { $lte: onHand } },
        { $set: { onHand }, $inc: { revision: 1 } },
        { session }
      )
      if (!updated.matchedCount) throw new InventoryError("conflict")
    },
    async dueReservations(now: Date, limit: number) {
      assertClock(now)
      assertQuantity(limit, 1)
      return reservations
        .find(
          { state: "held", expiresAt: { $lte: now } },
          { projection: { _id: 1 } }
        )
        .sort({ expiresAt: 1, _id: 1 })
        .limit(limit)
        .map(({ _id }) => _id)
        .toArray()
    },
  }
}
