import "server-only"

import { moneyFromMinor } from "@workspace/money"
import type { PaymentReader, PaymentStatus } from "./contracts.ts"

// Official Payments API, https://docs.moyasar.com/api/payments/02-fetch-payment
const PAYMENT_API = "https://api.moyasar.com/v1/payments/"
const statuses = {
  initiated: "pending",
  authorized: "authorized",
  paid: "captured",
  captured: "captured",
  failed: "failed",
  expired: "failed",
  voided: "failed",
  refunded: "refunded",
  verified: "requires-review",
} as const satisfies Record<string, PaymentStatus>

function minor(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new Error("INVALID_MOYASAR_RESPONSE")
  return String(value)
}

export function createMoyasarReader({
  secretKey,
  fetcher = fetch,
}: {
  secretKey: string
  fetcher?: typeof fetch
}): PaymentReader {
  if (!secretKey || /[\s:]/.test(secretKey))
    throw new Error("INVALID_MOYASAR_KEY")
  const authorization =
    "Basic " + Buffer.from(secretKey + ":").toString("base64")
  return {
    id: "moyasar",
    async read(reference, signal) {
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(reference))
        throw new Error("INVALID_MOYASAR_REFERENCE")
      const response = await fetcher(PAYMENT_API + reference, {
        headers: { authorization },
        redirect: "error",
        cache: "no-store",
        signal,
      })
      if (!response.ok) throw new Error("MOYASAR_LOOKUP_FAILED")
      const data: unknown = await response.json()
      if (
        !data ||
        typeof data !== "object" ||
        !("id" in data) ||
        data.id !== reference ||
        !("status" in data) ||
        typeof data.status !== "string" ||
        !Object.hasOwn(statuses, data.status) ||
        !("amount" in data) ||
        !("captured" in data) ||
        !("refunded" in data) ||
        !("currency" in data)
      )
        throw new Error("INVALID_MOYASAR_RESPONSE")

      return {
        provider: "moyasar",
        reference,
        status: statuses[data.status as keyof typeof statuses],
        amount: moneyFromMinor(minor(data.amount), data.currency),
        captured: moneyFromMinor(minor(data.captured), data.currency),
        refunded: moneyFromMinor(minor(data.refunded), data.currency),
      }
    },
  }
}
