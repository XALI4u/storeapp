import "server-only"
import { createHash, randomUUID } from "node:crypto"
import { MongoServerError, type ClientSession, type Db, type MongoClient } from "mongodb"
import { settleCheckoutCart } from "@workspace/commerce/carts/checkout"
import { createInventoryOperations } from "@workspace/commerce/inventory/server"
import { readStockHoldWindow } from "@workspace/commerce/inventory/config"
import { moneyFromMinor, validateMoney, type Money } from "@workspace/commerce/money"
import type { DigitalFile } from "../catalog/items/digital-file.ts"
import type { VariantChoice, OfferMode } from "../catalog/variants/contracts.ts"
import type { ShippingAddress, ShippingParcel } from "./delivery.ts"
import { initializeSubscriptions } from "./subscriptions.ts"
import {
  PaymentReferenceNotFound,
  verifyPayment,
  type PaymentCaptureGateway,
  type PaymentObservation,
  type PaymentReader,
} from "./payment.ts"

type Line = {
  offerId: string
  itemId: string
  variantId: string | null
  name: string
  offerName?: string
  sku?: string
  category?: string
  choices?: readonly VariantChoice[]
  mode: OfferMode
  digitalFile?: DigitalFile
  quantity: number
  unitPrice: Money
}
type Snapshot = {
  marketId: string
  country?: string
  taxPolicy?: "inclusive" | "exclusive"
  lines: readonly Line[]
  shipping?: {
    provider: string
    optionId: string
    amount: Money
    destination: string
    address?: ShippingAddress
    origin?: ShippingAddress
    parcel?: ShippingParcel
    carrier?: string
    serviceName?: string
    carrierCost?: Money
  }
  taxAdjustment: Money
  adjustments?: "sandbox"
  total: Money
}
export const ORDER_STATUSES = [
  "awaiting-payment",
  "payment-failed",
  "expired",
  "paid",
  "needs-settlement",
] as const
type OrderStatus = (typeof ORDER_STATUSES)[number]
type Order = {
  _id: string
  accountId: string
  fingerprint: string
  snapshot: Snapshot
  provider: string
  paymentReference?: string
  checkout?: {
    cartId: string
    revision: number
    locale: string
    intentId?: string
    returnReference?: string
    hostedClaimed?: true
    hostedUrl?: string
    dedicatedReturn?: true
    returnCheckUntil?: Date
  }
  holdUntil: Date | null
  createdAt: Date
  status: OrderStatus
  capturedAt?: Date
  paymentCheckedAt?: Date
  fulfillment?: {
    offerId: string
    status: "awaiting-preparation" | "ready-for-shipment" | "download-ready"
  }[]
}

function orderRecords(db: Db) {
  return db.collection<Order>("orders")
}

export async function readCustomerDownloads(db: Db, accountId: string, orderId?: string, before?: string) {
  const cursor = !orderId && before && /^[a-f0-9]{64}$/.test(before)
    ? await orderRecords(db).findOne({ _id: before, accountId, status: "paid" }, { projection: { capturedAt: 1 } })
    : null
  const limit = 20
  const orders = await orderRecords(db).find({
    accountId, status: "paid", "snapshot.lines.mode": "digital",
    ...(orderId ? { _id: orderId } : {}),
    ...(cursor?.capturedAt ? { $or: [
      { capturedAt: { $lt: cursor.capturedAt } },
      { capturedAt: cursor.capturedAt, _id: { $lt: cursor._id } },
    ] } : {}),
  }, { projection: { "snapshot.lines": 1 } }).sort({ capturedAt: -1, _id: -1 }).limit(orderId ? 1 : limit + 1).toArray()
  return {
    items: orders.slice(0, limit).flatMap((order) => order.snapshot.lines.flatMap((line) =>
      line.mode === "digital" && line.digitalFile
        ? [{ orderId: order._id, offerId: line.offerId, title: line.name, fileName: line.digitalFile.name }]
        : []
    )),
    next: orders.length > limit ? orders[limit - 1]!._id : null,
  }
}

export async function readCustomerDownload(db: Db, accountId: string, orderId: string, offerId: string) {
  if (!/^[a-f0-9]{64}$/.test(orderId)) return null
  const order = await orderRecords(db).findOne(
    { _id: orderId, accountId, status: "paid" },
    { projection: { "snapshot.lines": 1 } }
  )
  return order?.snapshot.lines.find((line) => line.mode === "digital" && line.offerId === offerId)?.digitalFile ?? null
}

function paymentEvents(db: Db) {
  return db.collection<{ _id: string; reference: string; processedAt: Date }>(
    "orderPaymentEvents"
  )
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
    { provider: 1, "snapshot.adjustments": 1, status: 1, paymentCheckedAt: 1, _id: 1 },
    { name: "order_sandbox_payment_checks" }
  )
  await orders.createIndex(
    { status: 1, _id: 1 },
    { name: "order_settlement_queue" }
  )
  await orders.createIndex({ accountId: 1, status: 1, capturedAt: 1 }, { name: "order_account_payment_history" })
  await orders.createIndex(
    { createdAt: -1, _id: -1 },
    { name: "order_recent" }
  )
  await orders.createIndex(
    { status: 1, createdAt: -1, _id: -1 },
    { name: "order_recent_by_status" }
  )
  await orders.createIndex(
    { "checkout.cartId": 1, status: 1, holdUntil: 1 },
    { name: "order_active_checkout" }
  )
  await orders.createIndex(
    { accountId: 1, status: 1, "snapshot.lines.mode": 1, capturedAt: -1, _id: -1 },
    { name: "order_account_downloads" }
  )
  await initializeSubscriptions(db)
}

function fingerprint(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex")
}

function validateSnapshot(input: Snapshot): Snapshot {
  const total = validateMoney(input.total)
  const money = (amount: Money) =>
    moneyFromMinor(
      amount.minor,
      total.currency,
      amount.currency === total.currency ? amount.scale : -1
    )
  if (
    !input.marketId ||
    !input.lines.length ||
    (input.shipping && (!input.shipping.provider || !input.shipping.optionId || !input.shipping.destination.trim())) ||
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
        (line.mode !== "ready" && line.mode !== "made-to-order" && line.mode !== "digital") ||
        (line.mode === "digital" && (!line.digitalFile?.id || !line.digitalFile.name ||
          !Number.isSafeInteger(line.digitalFile.byteLength) || line.digitalFile.byteLength < 1)) ||
        (line.mode !== "digital" && line.digitalFile !== undefined)
      )
        throw new Error("INVALID_ORDER_SNAPSHOT")
      return {
        offerId: line.offerId,
        itemId: line.itemId,
        variantId: line.variantId,
        name: line.name,
        ...(line.offerName === undefined ? {} : { offerName: line.offerName }),
        ...(line.sku && { sku: line.sku }),
        ...(line.category && { category: line.category }),
        ...(line.choices === undefined ? {} : { choices: line.choices }),
        mode: line.mode,
        ...(line.digitalFile && { digitalFile: line.digitalFile }),
        quantity: line.quantity,
        unitPrice: money(line.unitPrice),
      }
    })
    .sort((a, b) =>
      a.offerId < b.offerId ? -1 : Number(a.offerId > b.offerId)
    )
  if (new Set(lines.map(({ offerId }) => offerId)).size !== lines.length)
    throw new Error("INVALID_ORDER_SNAPSHOT")
  const physical = lines.some((line) => line.mode !== "digital")
  if (physical !== Boolean(input.shipping) || (physical && lines.some((line) => line.mode === "digital")))
    throw new Error("INVALID_ORDER_DELIVERY")
  const shipping = input.shipping && {
    provider: input.shipping.provider,
    optionId: input.shipping.optionId,
    amount: money(input.shipping.amount),
    destination: input.shipping.destination,
    ...(input.shipping.address === undefined ? {} : { address: input.shipping.address }),
    ...(input.shipping.origin === undefined ? {} : { origin: input.shipping.origin }),
    ...(input.shipping.parcel === undefined ? {} : { parcel: input.shipping.parcel }),
    ...(input.shipping.carrier === undefined ? {} : { carrier: input.shipping.carrier }),
    ...(input.shipping.serviceName === undefined ? {} : { serviceName: input.shipping.serviceName }),
    ...(input.shipping.carrierCost === undefined ? {} : { carrierCost: money(input.shipping.carrierCost) }),
  }
  const taxAdjustment = money(input.taxAdjustment)
  const subtotal = lines.reduce(
    (sum, row) => sum + BigInt(row.unitPrice.minor) * BigInt(row.quantity),
    0n
  )
  if (
    subtotal + (shipping ? BigInt(shipping.amount.minor) : 0n) + BigInt(taxAdjustment.minor) !==
    BigInt(total.minor)
  )
    throw new Error("INVALID_ORDER_TOTAL")
  return {
    marketId: input.marketId, lines, ...(shipping && { shipping }), taxAdjustment, total,
    ...(input.country === undefined ? {} : { country: input.country }),
    ...(input.taxPolicy === undefined ? {} : { taxPolicy: input.taxPolicy }),
    ...(input.adjustments === undefined ? {} : { adjustments: input.adjustments }),
  }
}

type CheckoutOrder = {
  revision: number
  locale: string
  destination?: string
  shippingOption?: Pick<NonNullable<Snapshot["shipping"]>, "provider" | "optionId">
  total: Money
  quote: (session: ClientSession) => Promise<{ cartId: string; snapshot: Snapshot }>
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

  async function settleCart(order: Order, session: ClientSession, now: Date, paid: boolean) {
    if (order.checkout)
      await settleCheckoutCart(db, session, {
        id: order.checkout.cartId,
        revision: order.checkout.revision,
        accountId: order.accountId,
      }, now, paid)
  }

  async function expireOrderHold(id: string, session: ClientSession, now: Date) {
    const expired = await orders.findOneAndUpdate(
      { _id: id, status: "awaiting-payment", holdUntil: { $lte: now } },
      { $set: { status: "expired" } },
      { session, returnDocument: "after" }
    )
    if (expired) {
      await inventory.settle(session, id, "expired", now)
      await settleCart(expired, session, now, false)
    }
    return expired
  }

  async function applyPayment(
    observed: PaymentObservation,
    event?: { id: string; expected: "captured" | "failed" }
  ) {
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
        if (event) {
          const stored = await paymentEvents(db).findOne({ _id: event.id }, { session })
          if (stored) {
            if (stored.reference !== observed.reference) throw new Error("PAYMENT_EVENT_CONFLICT")
            return order.status
          }
          // Retry delivery if the provider's read endpoint has not reached the event yet.
          if (payment === "pending" || payment === "authorized" ||
            (event.expected === "captured" && payment === "failed"))
            throw new Error("PAYMENT_EVENT_NOT_READY")
          await paymentEvents(db).insertOne({
            _id: event.id, reference: observed.reference, processedAt: clock(),
          }, { session })
        }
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
                  mode === "digital"
                    ? ("download-ready" as const)
                    : mode === "made-to-order"
                    ? ("awaiting-preparation" as const)
                    : ("ready-for-shipment" as const),
              }))
          await orders.updateOne(
            { _id: order._id },
            { $set: { status, capturedAt: now, fulfillment } },
            { session }
          )
          await settleCart(order, session, now, !late)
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
          await settleCart(order, session, now, false)
          return "payment-failed"
        }
        return order.status
      })
    )
  }

  async function insertOrder(
    session: ClientSession,
    order: Omit<Order, "createdAt" | "holdUntil" | "status">
  ) {
    const now = clock()
    const ready = order.snapshot.lines
      .filter((line) => line.mode === "ready")
      .map((line) => ({
        subject: { itemId: line.itemId, variantId: line.variantId },
        quantity: line.quantity,
      }))
    const holdUntil = ready.length ? new Date(now.getTime() + holdWindow) : null
    const record: Order = { ...order, holdUntil, createdAt: now, status: "awaiting-payment" }
    await orders.insertOne(record, { session })
    if (holdUntil) await inventory.reserve(session, order._id, ready, holdUntil, now)
    return record
  }

  return {
    async paidCheckoutHistory(accountId: string) {
      const [history] = await orders.aggregate<{ count: number; first: Date; last: Date }>([
        { $match: { accountId, status: "paid", capturedAt: { $type: "date" } } },
        { $group: { _id: null, count: { $sum: 1 }, first: { $min: "$capturedAt" }, last: { $max: "$capturedAt" } } },
      ]).toArray()
      return history ? { count: history.count, first: history.first, last: history.last } : { count: 0, first: null, last: null }
    },
    async startCheckout(accountId: string, provider: string, input: CheckoutOrder) {
      if (!accountId || !provider || !Number.isSafeInteger(input.revision) || input.revision < 0)
        throw new Error("INVALID_ORDER_IDENTITY")
      const _id = fingerprint([accountId, "checkout", provider, input.revision])
      const replay = (row: Order) => {
        if (!row.checkout || row.snapshot.shipping?.destination !== input.destination ||
          row.snapshot.total.minor !== input.total.minor ||
          row.snapshot.total.currency !== input.total.currency ||
          (input.shippingOption &&
            (row.snapshot.shipping?.provider !== input.shippingOption.provider ||
              row.snapshot.shipping?.optionId !== input.shippingOption.optionId))
        ) throw new Error("ORDER_OPERATION_CONFLICT")
        return row
      }
      try {
        return await client.withSession((session) =>
          session.withTransaction(async () => {
            const now = clock()
            const existing = await orders.findOne({ _id }, { session })
            if (existing) {
              const order = replay(existing)
              if (order.status === "awaiting-payment" && order.holdUntil && order.holdUntil <= now)
                return (await expireOrderHold(order._id, session, now)) ?? order
              return order
            }
            const quote = await input.quote(session)
            // The quote locks the cart before looking for an overlapping checkout.
            const outstanding = {
              accountId,
              "checkout.cartId": quote.cartId,
              status: "awaiting-payment",
            } as const
            const active = await orders.findOne(
              { ...outstanding, $or: [{ holdUntil: null }, { holdUntil: { $gt: now } }] },
              { session }
            )
            if (active) return active
            // Release this cart's expired stock before reserving it for the new order.
            const due = await orders.find({ ...outstanding, holdUntil: { $lte: now } }, {
              session,
              projection: { _id: 1 },
            }).toArray()
            for (const { _id: id } of due) {
              const expired = await expireOrderHold(id, session, now)
              if (expired?.checkout?.revision === input.revision) return expired
            }
            const snapshot = validateSnapshot(quote.snapshot)
            const local = await insertOrder(session, {
              _id, accountId, provider, snapshot,
              fingerprint: fingerprint([provider, snapshot]),
              ...(provider === "moyasar" ? { paymentReference: randomUUID() } : {}),
              checkout: { cartId: quote.cartId, revision: input.revision, locale: input.locale, dedicatedReturn: true,
                ...(provider !== "moyasar" && { returnReference: _id }),
              },
            })
            return local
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
    async checkoutOrder(accountId: string, provider: string | undefined, reference: string) {
      return orders.findOne({
        accountId, ...(provider && { provider }), checkout: { $exists: true },
        $or: [{ "checkout.returnReference": reference }, { paymentReference: reference }],
      })
    },
    async closeDigitalMoyasarCheckout(
      accountId: string,
      reference: string,
      inspect: (intentId: string, total: Money) => Promise<"closed" | "open" | "fulfilled">
    ) {
      const order = await orders.findOne({
        accountId, provider: "moyasar", paymentReference: reference,
        status: "awaiting-payment", holdUntil: null, checkout: { $exists: true },
      })
      if (!order?.checkout || !order.snapshot.lines.every(({ mode }) => mode === "digital"))
        return "changed"
      const { intentId } = order.checkout
      if (intentId) {
        const state = await inspect(intentId, order.snapshot.total)
        if (state !== "closed") return state
      }
      return client.withSession((session) => session.withTransaction(async () => {
        const closed = await orders.findOneAndUpdate(
          {
            _id: order._id, accountId, status: "awaiting-payment",
            "checkout.intentId": intentId ?? { $exists: false },
          },
          { $set: { status: "expired" } },
          { session, returnDocument: "after" }
        )
        if (!closed) return "changed"
        await settleCart(closed, session, clock(), false)
        return "closed"
      }))
    },
    async claimCheckoutReturnCheck(id: string, accountId: string, until: Date) {
      const now = clock()
      return orders.findOneAndUpdate({
        _id: id, accountId, status: { $in: ["awaiting-payment", "expired"] },
        checkout: { $exists: true }, paymentReference: { $exists: true },
        $or: [{ "checkout.returnCheckUntil": { $exists: false } }, { "checkout.returnCheckUntil": { $lte: now } }],
      }, { $set: { "checkout.returnCheckUntil": until } }, { returnDocument: "after" })
    },
    async claimHostedCheckout(id: string, provider: string) {
      return orders.findOneAndUpdate({
        _id: id, provider, status: "awaiting-payment",
        "checkout.hostedClaimed": { $exists: false },
        "snapshot.adjustments": "sandbox",
        $or: [{ holdUntil: null }, { holdUntil: { $gt: clock() } }],
      }, { $set: { "checkout.hostedClaimed": true, "checkout.returnReference": id } }, { returnDocument: "after" })
    },
    async saveHostedCheckout(id: string, provider: string, reference: string, url: string) {
      return orders.findOneAndUpdate({
        _id: id, provider, "checkout.hostedClaimed": true,
        paymentReference: { $exists: false },
      }, { $set: { paymentReference: reference, "checkout.hostedUrl": url } }, { returnDocument: "after" })
    },
    async rejectHostedCheckout(id: string, provider: string) {
      return client.withSession((session) => session.withTransaction(async () => {
        const order = await orders.findOneAndUpdate({
          _id: id, provider, status: "awaiting-payment", "checkout.hostedClaimed": true,
          paymentReference: { $exists: false },
        }, { $set: { status: "payment-failed" } }, { session })
        if (!order) return
        const now = clock()
        if (order.holdUntil) await inventory.settle(session, id, "failed", now)
        await settleCart(order, session, now, false)
      }))
    },
    async saveCheckoutIntent(id: string, intentId: string) {
      const saved = await orders.findOneAndUpdate({
        _id: id, checkout: { $exists: true }, status: "awaiting-payment",
        "checkout.intentId": { $exists: false },
      }, { $set: { "checkout.intentId": intentId } }, { returnDocument: "after" })
      return saved ?? orders.findOne({ _id: id })
    },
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

      try {
        return await client.withSession((session) =>
          session.withTransaction(async () => {
            const existing = await orders.findOne({ _id }, { session })
            if (existing) return replay(existing)
            return insertOrder(session, {
              _id,
              accountId,
              fingerprint: request,
              provider,
              snapshot,
            })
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
    // The caller supplies a reader from trusted server configuration.
    async reconcilePayment(
      reader: PaymentReader,
      reference: string,
      signal?: AbortSignal
    ) {
      if (typeof reference !== "string" || !reference)
        throw new Error("INVALID_PAYMENT_REFERENCE")
      const bound = await orders.findOne(
        { provider: reader.id, paymentReference: reference },
        { projection: { _id: 1 } }
      )
      if (!bound) throw new Error("ORDER_PAYMENT_NOT_FOUND")
      // External reads stay outside the transaction so retries only repeat local writes.
      const observed = await reader.read(reference, signal)
      if (observed.provider !== reader.id || observed.reference !== reference)
        throw new Error("PAYMENT_MISMATCH")
      return applyPayment(observed)
    },
    async reconcileCheckoutEvent(
      reader: PaymentReader,
      event: { id: string; reference: string; expected: "captured" | "failed" },
      signal?: AbortSignal
    ) {
      const bound = await orders.findOne(
        { provider: reader.id, paymentReference: event.reference, "snapshot.adjustments": "sandbox" },
        { projection: { _id: 1 } }
      )
      if (!bound) return false
      const id = fingerprint([reader.id, "sandbox", event.id])
      const stored = await paymentEvents(db).findOne({ _id: id })
      if (stored) {
        if (stored.reference !== event.reference) throw new Error("PAYMENT_EVENT_CONFLICT")
        return true
      }
      const observed = await reader.read(event.reference, signal)
      if (observed.provider !== reader.id || observed.reference !== event.reference)
        throw new Error("PAYMENT_MISMATCH")
      await applyPayment(observed, { id, expected: event.expected })
      return true
    },
    async reconcileSandboxAuthorization(
      gateway: PaymentCaptureGateway,
      { id, reference }: { id: string; reference: string },
      signal?: AbortSignal
    ) {
      const match = {
        provider: gateway.id,
        paymentReference: reference,
        "snapshot.adjustments": "sandbox",
      } as const
      const order = await orders.findOne(match)
      if (!order) return false
      const eventId = fingerprint([gateway.id, "sandbox", id])
      const stored = await paymentEvents(db).findOne({ _id: eventId })
      if (stored) {
        if (stored.reference !== reference) throw new Error("PAYMENT_EVENT_CONFLICT")
        return true
      }
      const observed = await gateway.read(reference, signal)
      const expected = { provider: gateway.id, reference, amount: order.snapshot.total }
      const status = verifyPayment(expected, observed)
      if (status === "captured" || status === "failed") {
        await applyPayment(observed, { id: eventId, expected: status })
        return true
      }
      if (status === "pending") throw new Error("PAYMENT_EVENT_NOT_READY")
      if (status !== "authorized") return true

      const current = await orders.findOne({
        ...match, _id: order._id, status: "awaiting-payment", holdUntil: { $gt: clock() },
      }, { projection: { holdUntil: 1 } })
      if (!order.snapshot.shipping || !current?.holdUntil || !(await inventory.hasActiveHold(order._id, clock())))
        return true
      const remaining = current.holdUntil.getTime() - clock().getTime()
      if (remaining <= 0) return true
      const deadline = AbortSignal.timeout(Math.min(remaining, 2 ** 31 - 1))
      try {
        await gateway.capture(reference, {
          total: order.snapshot.total, shipping: order.snapshot.shipping.amount, tax: order.snapshot.taxAdjustment,
        }, signal ? AbortSignal.any([signal, deadline]) : deadline)
      } catch {
        // An interrupted request can have captured. Read before deciding to retry.
      }
      const confirmed = await gateway.read(reference, signal)
      const actual = verifyPayment(expected, confirmed)
      if (actual === "captured" || actual === "failed")
        await applyPayment(confirmed, { id: eventId, expected: actual })
      else throw new Error("PAYMENT_CAPTURE_UNCONFIRMED")
      return true
    },
    async reconcileSandboxPayments(
      reader: PaymentReader,
      { limit, since, signal }: { limit: number; since: Date; signal?: AbortSignal }
    ) {
      if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isFinite(since.getTime()))
        throw new Error("INVALID_ORDER_BATCH")
      const candidates = await orders.find(
        {
          provider: reader.id,
          "snapshot.adjustments": "sandbox",
          status: { $in: ["awaiting-payment", "payment-failed", "expired"] },
          createdAt: { $gte: since },
          paymentReference: { $exists: true },
        },
        { projection: { _id: 1, paymentReference: 1 } }
      ).sort({ paymentCheckedAt: 1, _id: 1 }).limit(limit).toArray()
      const result = { selected: candidates.length, checked: 0, notFound: 0, failed: 0, paid: 0, needsSettlement: 0 }
      for (const candidate of candidates) {
        const reference = candidate.paymentReference
        if (!reference) continue
        signal?.throwIfAborted()
        // Advance on each attempt so a broken provider record can't starve the batch.
        await orders.updateOne({ _id: candidate._id }, { $set: { paymentCheckedAt: clock() } })
        try {
          const observed = await reader.read(reference, signal)
          if (observed.provider !== reader.id || observed.reference !== reference)
            throw new Error("PAYMENT_MISMATCH")
          const status = await applyPayment(observed)
          result.checked++
          if (status === "paid") result.paid++
          if (status === "needs-settlement") result.needsSettlement++
        } catch (error) {
          if (error instanceof PaymentReferenceNotFound) result.notFound++
          else result.failed++
        }
      }
      return result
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
      let released = 0
      for (const { _id } of due) {
        const expired = await client.withSession((session) =>
          session.withTransaction(() => expireOrderHold(_id, session, now))
        )
        if (expired) released++
      }
      return { selected: due.length, released }
    },
  }
}

// A bounded projection for the authorized merchant settlement queue.
const SETTLEMENT_PAGE_SIZE = 20

export function readMerchantOrder(db: Db, id: string): Promise<Order | null> {
  if (!/^[0-9a-f]{64}$/.test(id)) return Promise.resolve(null)
  return orderRecords(db).findOne({ _id: id })
}

export async function listOrders(db: Db, after?: string, status?: OrderStatus) {
  if (after !== undefined && !/^[0-9a-f]{64}$/.test(after))
    throw new Error("INVALID_ORDER_CURSOR")
  const records = orderRecords(db)
  const cursor = after ? await records.findOne({ _id: after }, { projection: { createdAt: 1 } }) : null
  if (after && !cursor) return { items: [], next: null }
  const rows = await records.find(
    {
      ...(status ? { status } : {}),
      ...(cursor ? { $or: [
        { createdAt: { $lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { $lt: cursor._id } },
      ] } : {}),
    },
    { projection: {
      "snapshot.total": 1, "snapshot.adjustments": 1,
      status: 1, provider: 1, paymentReference: 1, createdAt: 1,
    } }
  ).sort({ createdAt: -1, _id: -1 }).limit(SETTLEMENT_PAGE_SIZE + 1).toArray()
  const page = rows.slice(0, SETTLEMENT_PAGE_SIZE)
  return {
    items: page.map((row) => ({
      id: row._id,
      reference: row.paymentReference ?? row._id,
      status: row.status,
      total: row.snapshot.total,
      sandbox: row.snapshot.adjustments === "sandbox",
      provider: row.provider,
      createdAt: row.createdAt,
    })),
    next: rows.length > SETTLEMENT_PAGE_SIZE ? page.at(-1)!._id : null,
  }
}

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
