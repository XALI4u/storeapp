import "server-only"

import { randomUUID } from "node:crypto"
import { MongoServerError, type Db } from "mongodb"
import type { Money } from "@workspace/commerce/money"
import {
  copyLegacySubscriptionPlan,
  readSubscriptionServices,
  readSubscriptionOffer,
} from "./subscription-services.ts"

export {
  listPublishedSubscriptionServices,
  listSubscriptionServices,
  publishedSubscriptionPlanLimit,
  readSubscriptionOffer,
  saveSubscriptionPlan,
  saveSubscriptionService,
  subscriptionIdentifier,
} from "./subscription-services.ts"
type State = "pending" | "active" | "past-due" | "paused" | "ending" | "ended"
export type SubscriptionRenewalChange = "pause" | "resume" | "cancel"
type Subscription = {
  _id: string
  accountId: string
  serviceId: string
  planId: string
  dedicatedReturn?: true
  locale: string
  email: string
  name: string
  createdAt: Date
  price: Money
  gateway: string
  providerReference?: string
  checkout?: { reference: string; url: string }
  returnCheckUntil?: Date
  reconciliationCheckedAt?: Date
  closed: boolean
  state: State
  paidUntil?: Date
  nextPaymentAt?: Date
  stateAt?: Date
}

export type SubscriptionObservation = {
  id: string
  reference: string
  gateway: string
  state: Exclude<State, "pending">
  at: Date
  nextPaymentAt?: Date
  paid?: { reference: string; price: Money; from: Date; until: Date }
}

export function subscriptionRenewalChanges(
  row: Pick<
    Subscription,
    "closed" | "gateway" | "providerReference" | "state" | "paidUntil"
  >
): SubscriptionRenewalChange[] {
  if (
    row.closed ||
    row.gateway !== "stripe" ||
    !row.providerReference ||
    !row.paidUntil
  )
    return []
  if (row.state === "active") return ["pause", "cancel"]
  if (row.state === "paused") return ["resume", "cancel"]
  if (row.state === "past-due") return ["cancel"]
  return []
}

const memberships = (db: Db) => db.collection<Subscription>("subscriptions")
const cycles = (db: Db) =>
  db.collection<{
    _id: string
    subscriptionId: string
    from: Date
    until: Date
    price: Money
  }>("subscriptionPayments")

export async function initializeSubscriptions(db: Db) {
  await memberships(db).createIndex(
    { gateway: 1, closed: 1, reconciliationCheckedAt: 1, _id: 1 },
    { name: "subscription_reconciliation_batch" }
  )
  await memberships(db).createIndex(
    { accountId: 1, serviceId: 1 },
    {
      name: "subscription_open_service",
      unique: true,
      partialFilterExpression: {
        closed: { $eq: false },
        serviceId: { $exists: true },
      },
    }
  )
  await memberships(db).createIndex(
    { gateway: 1, providerReference: 1 },
    {
      name: "subscription_provider_identity",
      unique: true,
      partialFilterExpression: { providerReference: { $exists: true } },
    }
  )
  await memberships(db).createIndex(
    { accountId: 1, paidUntil: -1 },
    { name: "subscription_account_access" }
  )
  await memberships(db).createIndex(
    { createdAt: -1, _id: -1 },
    { name: "subscription_recent" }
  )
  await cycles(db).createIndex(
    { subscriptionId: 1, from: 1, until: 1 },
    { name: "subscription_paid_period" }
  )
}

export async function migrateSubscriptionServices(db: Db) {
  await initializeSubscriptions(db)
  const migrated = await db.client.withSession((session) =>
    session.withTransaction(async () => {
      const legacyId = await copyLegacySubscriptionPlan(db, session)
      const legacy = { serviceId: { $exists: false } }
      if (!legacyId) {
        if (await memberships(db).findOne(legacy, { session }))
          throw new Error("LEGACY_SUBSCRIPTION_PLAN_MISSING")
        return 0
      }
      const result = await memberships(db).updateMany(
        legacy,
        { $set: { serviceId: legacyId, planId: legacyId } },
        { session }
      )
      return result.modifiedCount
    })
  )
  try {
    await memberships(db).dropIndex("subscription_open_account")
  } catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== 27) throw error
  }
  return migrated
}

export async function beginSubscription(
  db: Db,
  input: {
    accountId: string
    email: string
    gateway: string
    locale: string
    revision: number
    serviceId: string
    planId: string
  }
) {
  const now = new Date()
  const { accountId, serviceId, planId } = input
  const offer = await readSubscriptionOffer(db, serviceId, planId)
  const name = offer?.plan.translations[input.locale]?.name
  if (!offer || !name || offer.plan.revision !== input.revision)
    throw new Error("SUBSCRIPTION_PLAN_CONFLICT")
  const open = { accountId, serviceId, closed: false }
  const selected = (membership: Subscription) => {
    if (membership.planId !== planId)
      throw new Error("SUBSCRIPTION_SERVICE_OCCUPIED")
    return membership
  }
  await memberships(db).updateMany(
    {
      ...open,
      state: "ended",
      $or: [{ paidUntil: { $exists: false } }, { paidUntil: { $lte: now } }],
    },
    { $set: { closed: true } }
  )
  const existing = await memberships(db).findOne(open)
  if (existing) return selected(existing)
  const row: Subscription = {
    _id: randomUUID(),
    accountId,
    serviceId,
    planId,
    dedicatedReturn: true,
    email: input.email,
    locale: input.locale,
    gateway: input.gateway,
    name,
    price: offer.plan.price,
    state: "pending",
    closed: false,
    createdAt: now,
  }
  try {
    await memberships(db).insertOne(row)
    return row
  } catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== 11000)
      throw error
    const concurrent = await memberships(db).findOne(open)
    if (!concurrent) throw error
    return selected(concurrent)
  }
}

export function readCustomerSubscriptions(db: Db, accountId: string) {
  return memberships(db)
    .aggregate<Subscription>([
      { $match: { accountId } },
      { $sort: { closed: 1, createdAt: -1, _id: -1 } },
      { $group: { _id: "$serviceId", row: { $first: "$$ROOT" } } },
      { $replaceWith: "$row" },
      { $sort: { createdAt: -1, _id: -1 } },
    ])
    .toArray()
}

export async function readPendingSubscriptionCheckout(
  db: Db,
  accountId: string,
  id: string
) {
  const row = await memberships(db).findOne(
    {
      _id: id,
      accountId,
      gateway: "stripe",
      closed: false,
      state: "pending",
      providerReference: { $exists: false },
    },
    { projection: { checkout: 1 } }
  )
  return row?.checkout ?? null
}

export function readSubscriptionReturn(db: Db, accountId: string, id: string) {
  return memberships(db).findOne({ _id: id, accountId })
}

export function claimSubscriptionReturnCheck(
  db: Db,
  accountId: string,
  id: string,
  until: Date
) {
  return memberships(db).findOneAndUpdate(
    {
      _id: id,
      accountId,
      gateway: "stripe",
      closed: false,
      paidUntil: { $exists: false },
      "checkout.reference": { $exists: true },
      $or: [
        { returnCheckUntil: { $exists: false } },
        { returnCheckUntil: { $lte: new Date() } },
      ],
    },
    { $set: { returnCheckUntil: until } },
    { returnDocument: "after" }
  )
}

export async function matchSubscriptionCheckout(
  db: Db,
  id: string,
  reference: string
) {
  return memberships(db).findOne({
    _id: id,
    gateway: "stripe",
    "checkout.reference": reference,
  })
}

export async function reconcileSandboxStripeSubscriptions(
  db: Db,
  readers: {
    subscriptionCheckout: (
      input: { id: string; reference: string; price: Money },
      signal: AbortSignal
    ) => Promise<SubscriptionObservation | "expired" | null>
    subscriptionRenewal: (
      input: { id: string; reference: string },
      signal: AbortSignal
    ) => Promise<SubscriptionObservation>
  },
  { limit, since, signal }: { limit: number; since: Date; signal: AbortSignal }
) {
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isFinite(+since))
    throw new Error("INVALID_SUBSCRIPTION_BATCH")
  const now = new Date()
  const records = memberships(db)
  const rows = await records
    .find(
      {
        gateway: "stripe",
        closed: false,
        state: { $ne: "ended" },
        $or: [
          {
            paidUntil: { $exists: false },
            "checkout.reference": { $exists: true },
            createdAt: { $gte: since },
          },
          {
            paidUntil: { $exists: true },
            providerReference: { $exists: true },
            nextPaymentAt: { $lte: now },
          },
        ],
      },
      {
        projection: {
          _id: 1,
          checkout: 1,
          providerReference: 1,
          paidUntil: 1,
          price: 1,
        },
      }
    )
    .sort({ reconciliationCheckedAt: 1, _id: 1 })
    .limit(limit)
    .toArray()
  const result = { selected: rows.length, checked: 0, failed: 0 }
  for (const row of rows) {
    signal.throwIfAborted()
    await records.updateOne(
      { _id: row._id },
      { $set: { reconciliationCheckedAt: new Date() } }
    )
    try {
      const observation =
        row.paidUntil && row.providerReference
          ? await readers.subscriptionRenewal(
              { id: row._id, reference: row.providerReference },
              signal
            )
          : row.checkout &&
            (await readers.subscriptionCheckout(
              {
                id: row._id,
                reference: row.checkout.reference,
                price: row.price,
              },
              signal
            ))
      if (observation === "expired" && row.checkout)
        await expireSubscriptionCheckout(
          db,
          row._id,
          "stripe",
          row.checkout.reference
        )
      else if (observation && observation !== "expired") {
        if (
          observation.id !== row._id ||
          observation.gateway !== "stripe" ||
          !(await applySubscriptionObservation(db, observation))
        )
          throw new Error("SUBSCRIPTION_RECONCILIATION_MISMATCH")
      }
      result.checked++
    } catch {
      signal.throwIfAborted()
      result.failed++
    }
  }
  return result
}

export async function readCustomerSubscriptionDetails(
  db: Db,
  accountId: string,
  locale: string,
  now = new Date()
) {
  const rows = await readCustomerSubscriptions(db, accountId)
  if (!rows.length) return []
  const paidIds = rows
    .filter((row) => row.paidUntil && row.paidUntil > now)
    .map((row) => row._id)
  const [services, paid] = await Promise.all([
    readSubscriptionServices(
      db,
      rows.map(({ serviceId }) => serviceId)
    ),
    paidIds.length
      ? cycles(db)
          .find(
            {
              subscriptionId: { $in: paidIds },
              from: { $lte: now },
              until: { $gt: now },
            },
            { projection: { subscriptionId: 1 } }
          )
          .toArray()
      : [],
  ])
  const servicesById = new Map(
    services.map((service) => [service._id, service])
  )
  const entitled = new Set(paid.map((cycle) => cycle.subscriptionId))
  return rows.map((membership) => {
    const service = servicesById.get(membership.serviceId)
    const plan = service?.plans.find(({ id }) => id === membership.planId)
    return {
      membership,
      serviceName: service?.names[locale],
      content: entitled.has(membership._id)
        ? (plan?.translations[locale]?.content ?? null)
        : null,
    }
  })
}

export async function listSubscriptions(db: Db, after?: string) {
  const records = memberships(db)
  const cursor =
    typeof after === "string" && /^[a-f0-9-]{36}$/.test(after)
      ? await records.findOne({ _id: after })
      : null
  const limit = 20
  const rows = await records
    .find(
      cursor
        ? {
            $or: [
              { createdAt: { $lt: cursor.createdAt } },
              { createdAt: cursor.createdAt, _id: { $lt: cursor._id } },
            ],
          }
        : {}
    )
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .toArray()
  return {
    rows: rows.slice(0, limit),
    next: rows.length > limit ? rows[limit - 1]!._id : null,
  }
}

export async function expireSubscriptionCheckout(
  db: Db,
  id: string,
  gateway: string,
  reference?: string
) {
  await memberships(db).updateOne(
    {
      _id: id,
      gateway,
      state: "pending",
      providerReference: { $exists: false },
      ...(reference && {
        $or: [
          { "checkout.reference": reference },
          { checkout: { $exists: false } },
        ],
      }),
    },
    { $set: { state: "ended", closed: true } }
  )
}

export async function saveSubscriptionCheckout(
  db: Db,
  id: string,
  gateway: string,
  checkout: { reference: string; url: string }
) {
  const row = await memberships(db).findOneAndUpdate(
    {
      _id: id,
      gateway,
      state: "pending",
      closed: false,
      checkout: { $exists: false },
      providerReference: { $exists: false },
    },
    { $set: { checkout } },
    { returnDocument: "after" }
  )
  return (
    row?.checkout ??
    (
      await memberships(db).findOne(
        { _id: id, gateway, state: "pending", closed: false },
        { projection: { checkout: 1 } }
      )
    )?.checkout
  )
}

export async function applySubscriptionObservation(
  db: Db,
  observation: SubscriptionObservation
) {
  return db.client.withSession((session) =>
    session.withTransaction(async () => {
      const rows = memberships(db)
      const row = await rows.findOne(
        { _id: observation.id, gateway: observation.gateway },
        { session }
      )
      if (
        !row ||
        row.closed ||
        (row.providerReference &&
          row.providerReference !== observation.reference)
      )
        return false

      const paid = observation.paid
      if (paid) {
        if (
          paid.price.currency !== row.price.currency ||
          paid.price.minor !== row.price.minor ||
          paid.from >= paid.until
        )
          throw new Error("SUBSCRIPTION_PAYMENT_MISMATCH")
        const result = await cycles(db).updateOne(
          {
            _id: observation.gateway + ":" + paid.reference,
            subscriptionId: row._id,
            from: paid.from,
            until: paid.until,
            "price.currency": paid.price.currency,
            "price.minor": paid.price.minor,
          },
          { $setOnInsert: { price: paid.price } },
          { session, upsert: true }
        )
        if (
          result.upsertedCount &&
          (!row.paidUntil || paid.until > row.paidUntil)
        ) {
          await rows.updateOne(
            { _id: row._id },
            {
              $set: { paidUntil: paid.until },
            },
            { session }
          )
        }
      }

      if (!row.stateAt || observation.at >= row.stateAt) {
        const nextPaymentAt =
          observation.state === "past-due"
            ? (row.paidUntil ?? observation.nextPaymentAt)
            : observation.nextPaymentAt
        await rows.updateOne(
          { _id: row._id },
          {
            $set: {
              providerReference: observation.reference,
              stateAt: observation.at,
              state: observation.state,
              ...(nextPaymentAt && { nextPaymentAt }),
            },
            ...(!nextPaymentAt && { $unset: { nextPaymentAt: "" } }),
          },
          { session }
        )
      }
      return true
    })
  )
}

export function subscriptionDisplayState(
  row: { state: State; paidUntil?: Date },
  now = new Date()
): State {
  if (row.state !== "active") return row.state
  if (!row.paidUntil) return "pending"
  return row.paidUntil > now ? "active" : "past-due"
}

export async function changeSubscriptionRenewal(
  db: Db,
  input: { id: string; accountId?: string; change: SubscriptionRenewalChange },
  update: (input: {
    id: string
    reference: string
    change: SubscriptionRenewalChange
  }) => Promise<SubscriptionObservation>
) {
  if (
    typeof input.id !== "string" ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(input.id)
  )
    return false
  const row = await memberships(db).findOne({
    _id: input.id,
    ...(input.accountId !== undefined && { accountId: input.accountId }),
  })
  if (
    !row?.providerReference ||
    !subscriptionRenewalChanges(row).includes(input.change)
  )
    return false
  const observation = await update({
    id: row._id,
    reference: row.providerReference,
    change: input.change,
  })
  if (
    observation.id !== row._id ||
    observation.reference !== row.providerReference ||
    observation.gateway !== row.gateway ||
    observation.paid
  )
    return false
  return applySubscriptionObservation(db, observation)
}
