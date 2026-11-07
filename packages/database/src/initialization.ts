import "server-only"
import { randomUUID } from "node:crypto"
import { setTimeout as delay } from "node:timers/promises"
import type { Db, Filter } from "mongodb"

export const INITIALIZATION_COLLECTION = "storeInitialization"
const LOCK_ID = "deployment"
type Lock = {
  _id: string
  owner: string | null
  expiresAt: Date
  currentStep?: string | null
  lastCompletedAt?: Date
}
type Policy = { leaseMs: number; waitMs: number }

/** Deployment-owned defaults, overridable for slower CI/database connections. */
export function readInitializationPolicy(
  env: Readonly<Record<string, string | undefined>>
): Policy {
  const integer = (key: string, fallback: number) => {
    const raw = env[key]
    if (raw === undefined) return fallback
    if (
      !/^\d+$/.test(raw) ||
      !Number.isSafeInteger(Number(raw)) ||
      Number(raw) < 3 ||
      Number(raw) > 2 ** 31 - 1
    )
      throw new Error(`INVALID_INITIALIZATION_POLICY:${key}`)
    return Number(raw)
  }
  return {
    leaseMs: integer("DATABASE_INITIALIZATION_LEASE_MS", 30_000),
    waitMs: integer("DATABASE_INITIALIZATION_WAIT_MS", 120_000),
  }
}

/** Only replay-safe additive work belongs here. A lease cannot fence in-flight DDL. */
export async function initializeDatabase(
  db: Db,
  steps: readonly { id: string; run: () => Promise<unknown> }[],
  policy: Policy
) {
  if (
    !steps.length ||
    new Set(steps.map((step) => step.id)).size !== steps.length
  )
    throw new Error("INVALID_INITIALIZATION_STEPS")
  const locks = db.collection<Lock>(INITIALIZATION_COLLECTION)
  const owner = randomUUID()
  const writeConcern = { w: "majority" as const }
  try {
    await locks.updateOne(
      { _id: LOCK_ID },
      {
        $setOnInsert: { owner: null, expiresAt: new Date(0) },
      },
      { upsert: true, writeConcern }
    )
  } catch (error) {
    // The first two deployments can race to create the one _id-protected record.
    if (!(error instanceof Error && "code" in error && error.code === 11000))
      throw error
  }
  const expiry = { $add: ["$$NOW", policy.leaseMs] }
  const deadline = performance.now() + policy.waitMs
  for (;;) {
    const claimed = await locks.findOneAndUpdate(
      {
        _id: LOCK_ID,
        $or: [{ owner: null }, { $expr: { $lte: ["$expiresAt", "$$NOW"] } }],
      },
      [
        {
          $set: {
            owner,
            expiresAt: expiry,
            currentStep: null,
            startedAt: "$$NOW",
          },
        },
      ],
      { returnDocument: "after", writeConcern }
    )
    if (claimed) break
    if (performance.now() >= deadline)
      throw new Error("INITIALIZATION_LOCK_TIMEOUT")
    await delay(
      Math.min(policy.leaseMs / 3, Math.max(1, deadline - performance.now()))
    )
  }
  const held: Filter<Lock> = {
    _id: LOCK_ID,
    owner,
    $expr: { $gt: ["$expiresAt", "$$NOW"] },
  }
  let leaseLost = false
  const renew = async () => {
    if (leaseLost) throw new Error("INITIALIZATION_LEASE_LOST")
    const result = await locks.updateOne(
      held,
      [{ $set: { expiresAt: expiry } }],
      { writeConcern }
    )
    if (!result.matchedCount) {
      leaseLost = true
      throw new Error("INITIALIZATION_LEASE_LOST")
    }
  }
  const controller = new AbortController()
  const heartbeat = (async () => {
    try {
      while (!controller.signal.aborted) {
        await delay(policy.leaseMs / 3, undefined, {
          signal: controller.signal,
        })
        await renew()
      }
    } catch {
      if (!controller.signal.aborted) leaseLost = true
    }
  })()
  try {
    for (const step of steps) {
      await renew()
      const result = await locks.updateOne(
        held,
        { $set: { currentStep: step.id } },
        { writeConcern }
      )
      if (!result.matchedCount) throw new Error("INITIALIZATION_LEASE_LOST")
      try {
        await step.run()
      } catch {
        throw new Error(`INITIALIZATION_STEP_FAILED:${step.id}`)
      }
      await renew()
    }
    const result = await locks.updateOne(
      held,
      [{ $set: { lastCompletedAt: "$$NOW", currentStep: null } }],
      { writeConcern }
    )
    if (!result.matchedCount) throw new Error("INITIALIZATION_LEASE_LOST")
  } finally {
    controller.abort()
    await heartbeat
    // An obsolete process must never release a successor's lease.
    await locks.updateOne(
      { _id: LOCK_ID, owner },
      { $set: { owner: null, expiresAt: new Date(0) } },
      { writeConcern }
    )
  }
}
