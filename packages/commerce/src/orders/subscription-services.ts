import "server-only"

import { randomUUID } from "node:crypto"
import type { ClientSession, Db } from "mongodb"
import { moneyFromMinor, type Money } from "@workspace/commerce/money"

export const publishedSubscriptionPlanLimit = 3
const legacyId = "monthly"

type Translation = { name: string; description: string; content: string }
type PlanInput = {
  price: Money
  translations: Record<string, Translation>
  published: boolean
}
type Plan = PlanInput & { id: string; revision: number }
type ServiceNames = Record<string, string>
type Service = {
  _id: string
  revision: number
  names: ServiceNames
  plans: Plan[]
}

const services = (db: Db) => db.collection<Service>("subscriptionServices")

export function subscriptionIdentifier(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (value === legacyId ||
      /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value))
  )
}

export async function copyLegacySubscriptionPlan(
  db: Db,
  session: ClientSession
) {
  const legacy = await db
    .collection<Omit<Plan, "id" | "published"> & { _id: string }>(
      "subscriptionPlans"
    )
    .findOne({ _id: legacyId }, { session })
  if (!legacy) return null
  await services(db).updateOne(
    { _id: legacyId },
    {
      $setOnInsert: {
        revision: 1,
        names: Object.fromEntries(
          Object.entries(legacy.translations).map(([locale, translation]) => [
            locale,
            translation.name,
          ])
        ),
        plans: [
          {
            id: legacyId,
            revision: legacy.revision,
            price: legacy.price,
            translations: legacy.translations,
            published: true,
          },
        ],
      },
    },
    { upsert: true, session }
  )
  return legacyId
}

export async function saveSubscriptionService(
  db: Db,
  input: { id: string | null; revision: number; names: ServiceNames }
) {
  if (!input.id) {
    const id = randomUUID()
    await services(db).insertOne({
      _id: id,
      revision: 1,
      names: input.names,
      plans: [],
    })
    return id
  }
  const result = await services(db).updateOne(
    { _id: input.id, revision: input.revision },
    { $set: { names: input.names }, $inc: { revision: 1 } }
  )
  if (!result.matchedCount) throw new Error("SUBSCRIPTION_SERVICE_CONFLICT")
  return input.id
}

export async function saveSubscriptionPlan(
  db: Db,
  selection: { serviceId: string; planId: string | null; revision: number },
  input: PlanInput
) {
  const price = moneyFromMinor(input.price.minor, input.price.currency)
  if (BigInt(price.minor) <= 0n) throw new Error("INVALID_SUBSCRIPTION_PLAN")
  const { serviceId, planId, revision } = selection
  const service = await services(db).findOne({ _id: serviceId, revision })
  if (!service) throw new Error("SUBSCRIPTION_SERVICE_CONFLICT")
  const current = service.plans.find(({ id }) => id === planId)
  if (planId && !current) throw new Error("INVALID_SUBSCRIPTION_PLAN")
  const plan = {
    ...input,
    price,
    id: current?.id ?? randomUUID(),
    revision: (current?.revision ?? 0) + 1,
  }
  const plans = current
    ? service.plans.map((entry) => (entry.id === current.id ? plan : entry))
    : [...service.plans, plan]
  if (
    plans.filter(({ published }) => published).length >
    publishedSubscriptionPlanLimit
  )
    throw new Error("SUBSCRIPTION_PLAN_LIMIT")
  const result = await services(db).updateOne(
    { _id: serviceId, revision },
    { $set: { plans }, $inc: { revision: 1 } }
  )
  if (!result.matchedCount) throw new Error("SUBSCRIPTION_SERVICE_CONFLICT")
  return plan.id
}

export function listSubscriptionServices(db: Db) {
  return services(db).find().sort({ _id: 1 }).toArray()
}

export function readSubscriptionServices(db: Db, ids: string[]) {
  return services(db)
    .find({ _id: { $in: ids } })
    .toArray()
}

export function listPublishedSubscriptionServices(db: Db, locale: string) {
  return services(db)
    .aggregate<{
      _id: string
      name?: string
      plans: {
        id: string
        revision: number
        price: Money
        name?: string
        description?: string
      }[]
    }>([
      { $match: { "plans.published": true } },
      { $sort: { _id: 1 } },
      {
        $project: {
          name: `$names.${locale}`,
          plans: {
            $map: {
              input: { $filter: { input: "$plans", cond: "$$this.published" } },
              as: "plan",
              in: {
                id: "$$plan.id",
                revision: "$$plan.revision",
                price: "$$plan.price",
                name: `$$plan.translations.${locale}.name`,
                description: `$$plan.translations.${locale}.description`,
              },
            },
          },
        },
      },
    ])
    .toArray()
}

export async function readSubscriptionOffer(
  db: Db,
  serviceId: string,
  planId: string
) {
  const service = await services(db).findOne({
    _id: serviceId,
    "plans.id": planId,
  })
  const plan = service?.plans.find(
    ({ id, published }) => id === planId && published
  )
  return service && plan ? { serviceId, names: service.names, plan } : null
}
