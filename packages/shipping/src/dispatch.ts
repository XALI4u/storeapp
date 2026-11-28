import "server-only"

import { randomUUID } from "node:crypto"
import { MongoServerError, type Db, type MongoClient } from "mongodb"
import type { ShippingAddress, ShippingParcel } from "./contracts.ts"
import type { OtoShipmentEvent } from "./oto-webhook.ts"
import {
  OtoShipmentError,
  otoStatusIsCancelled,
  type OtoOrderInput,
  type createOtoSandboxShipments,
} from "./oto-shipments.ts"
import { shipmentIsFinal, type ShipmentState } from "./tracking.ts"

type Oto = ReturnType<typeof createOtoSandboxShipments>
type ShipmentIntent =
  | ({ kind: "create" } & Pick<OtoOrderInput, "from" | "to" | "pickupCode">)
  | ({ kind: "correct" } & Pick<OtoOrderInput, "to">)
type ShipmentRequest = {
  _id: string
  revision: string
  state: "queued" | "failed"
  intent?: ShipmentIntent
  checkedAt?: Date
}

const requests = (db: Db) =>
  db.collection<ShipmentRequest>("otoSandboxShipmentRequests")

export async function readSandboxShipmentRequestState(db: Db, id: string) {
  return (
    (await requests(db).findOne({ _id: id }, { projection: { state: 1 } }))
      ?.state ?? null
  )
}

export async function readSandboxShipmentProgress(db: Db, id: string) {
  const request = await readSandboxShipmentRequestState(db, id)
  return { request, shipment: await readSandboxShipment(db, id) }
}

export async function queueSandboxShipment(
  db: Db,
  id: string,
  intent: ShipmentIntent
) {
  try {
    await requests(db).updateOne(
      { _id: id, state: "failed" },
      {
        $set: { state: "queued", intent, revision: randomUUID() },
        $unset: { checkedAt: "" },
      },
      { upsert: true }
    )
  } catch (error) {
    if (!(error instanceof MongoServerError && error.code === 11000))
      throw error
  }
  return readQueuedSandboxShipment(db, id)
}

export async function readQueuedSandboxShipment(db: Db, id: string) {
  const request = await requests(db).findOne(
    { _id: id, state: "queued" }, { projection: { revision: 1 } }
  )
  return request?.revision ?? null
}

export async function listQueuedSandboxShipments(db: Db, limit: number) {
  return requests(db).find({ state: "queued" }, { projection: { revision: 1 } })
    .sort({ checkedAt: 1, _id: 1 }).limit(limit).toArray()
}
type Shipment = {
  _id: string
  reference: string
  state: ShipmentState
  shipmentId?: string
  tracking?: string
  providerStatus?: string
  otoOrderId?: string
  checkedAt?: Date
  requestAcceptedAt?: Date
  correctionStartedAt?: Date
  pickupCode?: string
  providerEventAt?: Date
  maintenanceCheckedAt?: Date
  shipmentError?: { code: string; message?: string; at: Date }
}

function records(db: Db) {
  return db.collection<Shipment>("otoSandboxShipments")
}

export async function listSandboxShipmentsToSync(db: Db, limit: number) {
  if (!Number.isSafeInteger(limit) || limit < 1)
    throw new Error("INVALID_SHIPMENT_BATCH_LIMIT")
  return records(db).find({
    $or: [
      { state: { $in: ["requested", "created", "picked-up", "in-transit", "cancel-requested"] } },
      { state: { $in: ["delivered", "returned"] }, shipmentId: { $exists: false } },
    ],
  }, { projection: { _id: 1 } }).sort({ maintenanceCheckedAt: 1, _id: 1 }).limit(limit).toArray()
}

function canResubmit(shipment: Shipment | null) {
  return (
    shipment?.state === "requested" &&
    !shipment.shipmentId &&
    (shipment.providerStatus === "branchAssigned" ||
      shipment.providerStatus === "new")
  )
}

function carrierProgress(status: string): ShipmentState | undefined {
  if (otoStatusIsCancelled(status)) return "cancelled"
  switch (status) {
    case "delivered":
      return "delivered"
    case "returned":
      return "returned"
    case "inTransit":
    case "outForDelivery":
    case "arrivedTerminal":
      return "in-transit"
    case "pickedUp":
      return "picked-up"
  }
}

function observedState(existing: Shipment, next: ShipmentState | undefined) {
  if (!next || shipmentIsFinal(existing.state)) return existing.state
  if (next === "picked-up" && existing.state === "in-transit")
    return existing.state
  return next
}

export async function initializeSandboxDispatch(db: Db) {
  await requests(db).createIndex({ state: 1, checkedAt: 1, _id: 1 })
  await records(db).createIndex({ reference: 1 }, { unique: true })
  await records(db).createIndex({ state: 1, maintenanceCheckedAt: 1, _id: 1 })
}

export async function recordSandboxShipmentEvent(
  { db, client }: { db: Db; client: MongoClient },
  event: OtoShipmentEvent
) {
  const shipments = records(db)
  const events = db.collection<
    OtoShipmentEvent & { _id: string; receivedAt: Date; shipmentOrderId?: string }
  >("otoSandboxShipmentEvents")
  const receivedAt = new Date()
  try {
    const inserted = await client.withSession((session) =>
      session.withTransaction(async () => {
        const inserted = await events.updateOne(
          { _id: event.id },
          { $setOnInsert: { ...event, receivedAt } },
          { upsert: true, session }
        )
        if (!inserted.upsertedCount) return false
        const shipment = await shipments.findOne(
          { reference: event.reference },
          { session }
        )
        if (!shipment || shipmentIsFinal(shipment.state)) return true
        if (event.kind === "shipmentError") {
          if (
            shipment.state !== "requested" ||
            shipment.shipmentId ||
            (shipment.correctionStartedAt &&
              event.at <= shipment.correctionStartedAt) ||
            (shipment.shipmentError && event.at <= shipment.shipmentError.at)
          )
            return true
          await shipments.updateOne(
            { _id: shipment._id },
            {
              $set: {
                shipmentError: {
                  code: event.code,
                  message: event.message,
                  at: event.at,
                },
              },
            },
            { session }
          )
          await events.updateOne({ _id: event.id }, { $set: { shipmentOrderId: shipment._id } }, { session })
          return true
        }
        if (
          (shipment.providerEventAt && event.at <= shipment.providerEventAt) ||
          (shipment.correctionStartedAt &&
            event.at <= shipment.correctionStartedAt)
        )
          return true
        const progress = carrierProgress(event.status)
        const state = observedState(shipment, progress)
        if (!progress || state !== progress) return true
        await shipments.updateOne(
          { _id: shipment._id },
          {
            $set: {
              state,
              providerStatus: event.status,
              providerEventAt: event.at,
            },
            ...(state !== "requested" && { $unset: { shipmentError: "" } }),
          },
          { session }
        )
        await events.updateOne({ _id: event.id }, { $set: { shipmentOrderId: shipment._id } }, { session })
        return true
      })
    )
    if (inserted)
      console.info("OTO sandbox shipment event recorded", {
        kind: event.kind,
        deliveryLagMs: receivedAt.getTime() - event.at.getTime(),
      })
  } catch (error) {
    // A concurrent delivery can win the upsert. Its status write committed with it.
    if (!(
      error instanceof MongoServerError &&
      error.code === 11000 &&
      (await events.findOne({ _id: event.id }))
    ))
      throw error
  }
  return (await events.findOne({ _id: event.id }, { projection: { shipmentOrderId: 1 } }))?.shipmentOrderId
}

export function readSandboxShipment(db: Db, orderId: string) {
  return records(db).findOne({ _id: orderId })
}

export function createSandboxDispatch(db: Db, provider: Oto) {
  const shipments = records(db)

  async function sync(id: string, maxAgeMs = 0) {
    const existing = await readSandboxShipment(db, id)
    if (
      !existing ||
      (shipmentIsFinal(existing.state) &&
        (existing.state === "cancelled" || existing.shipmentId)) ||
      (existing.checkedAt &&
        Date.now() - existing.checkedAt.getTime() < maxAgeMs)
    )
      return existing
    const checkedAt = new Date()
    const status = await provider.status(existing.reference)
    if (!status) return existing
    const progress = status.cancelled
      ? "cancelled"
      : carrierProgress(status.state)
    const next =
      progress ??
      (status.shipmentId && existing.state === "requested"
        ? "created"
        : undefined)
    const state = observedState(existing, next)
    const tracking = status.tracking ?? existing.tracking ?? status.shipmentId
    return (
      (await shipments.findOneAndUpdate(
        {
          _id: id,
          state: existing.state,
          providerEventAt: existing.providerEventAt ?? { $exists: false },
          $or: [
            { checkedAt: { $exists: false } },
            { checkedAt: { $lte: checkedAt } },
          ],
        },
        {
          $set: {
            state,
            ...((!progress || progress === state) && {
              providerStatus: status.state,
            }),
            checkedAt,
            ...(status.otoOrderId && { otoOrderId: status.otoOrderId }),
            ...(status.shipmentId && { shipmentId: status.shipmentId }),
            ...(tracking && { tracking }),
          },
          ...(state !== "requested" && { $unset: { shipmentError: "" } }),
        },
        { returnDocument: "after" }
      )) ?? (await readSandboxShipment(db, id))
    )
  }

  return {
    sync,
    async syncForMaintenance(id: string) {
      await shipments.updateOne({ _id: id }, { $set: { maintenanceCheckedAt: new Date() } })
      return sync(id)
    },
    async syncPending(limit: number, signal?: AbortSignal) {
      if (!Number.isSafeInteger(limit) || limit < 1)
        throw new Error("INVALID_SHIPMENT_BATCH_LIMIT")
      const pending = await listSandboxShipmentsToSync(db, limit)
      const result = { selected: pending.length, checked: 0, failed: 0 }
      for (const { _id } of pending) {
        signal?.throwIfAborted()
        await shipments.updateOne(
          { _id },
          { $set: { maintenanceCheckedAt: new Date() } }
        )
        try {
          await sync(_id)
          result.checked++
        } catch {
          result.failed++
        }
      }
      return result
    },
    async start(id: string, order: OtoOrderInput, optionId: string) {
      if (await readSandboxShipment(db, id)) return sync(id)

      let remote = await provider.status(order.reference)
      if (!remote) {
        try {
          await provider.register(order)
        } catch (error) {
          // Registration uses the same merchant reference on every attempt.
          remote = await provider.status(order.reference)
          if (!remote) throw error
        }
      }

      try {
        await shipments.insertOne({
          _id: id,
          reference: order.reference,
          state: "requested",
          ...(order.pickupCode && { pickupCode: order.pickupCode }),
        })
      } catch (error) {
        if (error instanceof MongoServerError && error.code === 11000)
          return sync(id)
        throw error
      }
      // A timed-out or interrupted create request keeps its durable claim.
      // Later attempts only reconcile with OTO and never issue another create.
      if (!remote?.shipmentId && !remote?.cancelled) {
        try {
          await provider.create(order.reference, optionId)
          await shipments.updateOne(
            { _id: id },
            { $set: { requestAcceptedAt: new Date() } }
          )
        } catch (error) {
          if (error instanceof OtoShipmentError && error.rejected)
            await shipments.deleteOne({ _id: id, state: "requested" })
          throw error
        }
      }
      return sync(id)
    },
    async cancel(id: string) {
      const found = await sync(id)
      if (!found?.shipmentId || found.state !== "created") return found
      const { reference, shipmentId } = found
      const claimed = await shipments.updateOne(
        { _id: id, state: "created", shipmentId },
        { $set: { state: "cancel-requested" } }
      )
      if (claimed.modifiedCount !== 1) return sync(id)
      try {
        await provider.cancel(reference, shipmentId)
      } catch (error) {
        if (error instanceof OtoShipmentError && error.rejected)
          await shipments.updateOne(
            { _id: id, state: "cancel-requested" },
            { $set: { state: "created" } }
          )
        throw error
      }
      return sync(id)
    },
    async retryRejectedRecipient(
      id: string,
      address: ShippingAddress,
      parcel: ShippingParcel,
      recipient: OtoOrderInput["to"],
      optionId: string
    ) {
      const existing = await sync(id)
      if (!existing || !canResubmit(existing) || existing.correctionStartedAt)
        return existing
      const claimed = await shipments.updateOne(
        {
          _id: id,
          state: "requested",
          providerStatus: existing.providerStatus,
          shipmentId: { $exists: false },
          correctionStartedAt: { $exists: false },
        },
        { $set: { correctionStartedAt: new Date() } }
      )
      if (claimed.modifiedCount !== 1) return sync(id)
      let remote
      try {
        await provider.correctRecipient(
          existing.reference,
          address,
          parcel,
          recipient,
          existing.pickupCode
        )
        remote = await sync(id)
      } catch (error) {
        // No shipment mutation was sent during the recipient correction.
        await shipments.updateOne(
          { _id: id, state: "requested" },
          { $unset: { correctionStartedAt: "" } }
        )
        throw error
      }
      if (!canResubmit(remote) || remote?.providerStatus !== "branchAssigned") {
        await shipments.updateOne(
          { _id: id, state: "requested" },
          { $unset: { correctionStartedAt: "" } }
        )
        return remote
      }
      const submissionAt = new Date()
      const ready = await shipments.updateOne(
        { _id: id, state: "requested", shipmentId: { $exists: false } },
        {
          $set: { correctionStartedAt: submissionAt },
          $unset: { shipmentError: "" },
        }
      )
      if (!ready.matchedCount) return readSandboxShipment(db, id)
      try {
        await provider.create(existing.reference, optionId)
      } catch (error) {
        if (error instanceof OtoShipmentError && error.rejected)
          await shipments.updateOne(
            { _id: id, state: "requested" },
            { $unset: { correctionStartedAt: "" } }
          )
        throw error
      }
      await shipments.updateOne(
        { _id: id },
        { $set: { requestAcceptedAt: new Date() } }
      )
      return sync(id)
    },
    async label(id: string) {
      const shipment = await readSandboxShipment(db, id)
      if (
        !shipment?.shipmentId ||
        shipment.state === "cancelled" ||
        shipment.state === "cancel-requested"
      )
        return null
      return provider.label(shipment.reference)
    },
  }
}

export async function dispatchQueuedSandboxShipments(
  db: Db,
  dispatch: ReturnType<typeof createSandboxDispatch>,
  readOrder: (id: string) => Promise<{
    order: Omit<OtoOrderInput, "from" | "to" | "pickupCode">
    optionId: string
  } | null>,
  limit: number,
  signal?: AbortSignal,
  selected?: { id: string; revision: string }
) {
  if (!Number.isSafeInteger(limit) || limit < 1)
    throw new Error("INVALID_SHIPMENT_BATCH_LIMIT")
  const queue = requests(db)
  const pending = await queue
    .find({ state: "queued", ...(selected && { _id: selected.id, revision: selected.revision }) })
    .sort({ checkedAt: 1, _id: 1 })
    .limit(limit)
    .toArray()
  const result = {
    selected: pending.length,
    dispatched: 0,
    rejected: 0,
    failed: 0,
  }
  for (const request of pending) {
    signal?.throwIfAborted()
    const filter = {
      _id: request._id,
      state: "queued",
      revision: request.revision,
    } as const
    if (
      !(await queue.updateOne(filter, { $set: { checkedAt: new Date() } }))
        .matchedCount
    )
      continue
    try {
      const source = await readOrder(request._id)
      const { intent } = request
      if (!source || !intent) throw new OtoShipmentError(true)
      const { order, optionId } = source
      if (intent.kind === "create") {
        const { from, to, pickupCode } = intent
        await dispatch.start(
          request._id,
          { ...order, from, to, pickupCode },
          optionId
        )
      } else {
        await dispatch.retryRejectedRecipient(
          request._id,
          order.address,
          order.parcel,
          intent.to,
          optionId
        )
      }
      await queue.deleteOne(filter)
      result.dispatched++
    } catch (error) {
      if (error instanceof OtoShipmentError && error.rejected) {
        await queue.updateOne(filter, {
          $set: { state: "failed" },
          $unset: { intent: "" },
        })
        result.rejected++
      } else result.failed++
    }
  }
  return result
}
