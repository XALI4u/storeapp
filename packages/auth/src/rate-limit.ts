import { createHmac } from "node:crypto"
import type { Db } from "mongodb"

export const RATE_LIMIT_COLLECTION = "authRateLimits"

type RateLimitDocument = {
  _id: string
  count: number
  resetAt: Date
}

export function createRateLimitStorage(
  db: Db,
  secret: string,
  audience: string
) {
  return {
    async consume(key: string, rule: { window: number; max: number }) {
      const id = createHmac("sha256", secret)
        .update(JSON.stringify([audience, key]))
        .digest("hex")
      const expired = {
        $lte: [{ $ifNull: ["$resetAt", new Date(0)] }, "$$NOW"],
      }
      // One atomic server-side step; expiry checks do not depend on TTL cleanup.
      const update = [
        {
          $set: {
            resetAt: {
              $cond: [
                expired,
                { $add: ["$$NOW", rule.window * 1000] },
                "$resetAt",
              ],
            },
            count: {
              $cond: [
                expired,
                1,
                { $min: [{ $add: ["$count", 1] }, rule.max + 1] },
              ],
            },
          },
        },
      ]
      const collection = db.collection<RateLimitDocument>(RATE_LIMIT_COLLECTION)
      const consume = () =>
        collection.findOneAndUpdate({ _id: id }, update, {
          upsert: true,
          returnDocument: "after",
        })
      let row: RateLimitDocument | null
      try {
        row = await consume()
      } catch (error) {
        // Concurrent first inserts may race on the unique _id. Retry only that case.
        if (
          !(error instanceof Error) ||
          !("code" in error) ||
          error.code !== 11000
        )
          throw error
        row = await consume()
      }
      if (!row) throw new Error("Rate limit storage did not return a result")
      return {
        allowed: row.count <= rule.max,
        retryAfter:
          row.count <= rule.max
            ? null
            : Math.max(
                1,
                Math.ceil((row.resetAt.getTime() - Date.now()) / 1000)
              ),
      }
    },
  }
}
