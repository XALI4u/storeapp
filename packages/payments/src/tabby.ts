import "server-only"

import {
  decimalMoney,
  moneyFromMinor,
  parseMoney,
  type Money,
} from "@workspace/commerce/money"
import type {
  PaymentCaptureGateway,
  PaymentReader,
  PaymentStatus,
} from "./contracts.ts"
import { isRecord, lookup, paymentUuid } from "./lookup.ts"

// https://docs.tabby.ai/api-reference/payments/retrieve-a-payment
export const tabbyCurrencies: readonly string[] = ["SAR", "AED", "KWD"]

const PAYMENT_API = {
  global: "https://api.tabby.ai/api/v2/payments/",
  sa: "https://api.tabby.sa/api/v2/payments/",
} as const

function transactionTotal(entries: unknown, currency: string): Money {
  if (entries === null) return moneyFromMinor("0", currency)
  if (!Array.isArray(entries)) throw new Error("INVALID_TABBY_RESPONSE")
  const ids = new Set<string>()
  let total = 0n
  for (const entry of entries) {
    if (
      !isRecord(entry) ||
      typeof entry.id !== "string" ||
      !entry.id ||
      ids.has(entry.id)
    )
      throw new Error("INVALID_TABBY_RESPONSE")
    ids.add(entry.id)
    total += BigInt(parseMoney(entry.amount, currency).minor)
  }
  return moneyFromMinor(total.toString(), currency)
}

function paymentStatus(
  status: unknown,
  amount: Money,
  captured: Money,
  refunded: Money
): PaymentStatus {
  if (status === "CLOSED" && captured.minor === amount.minor)
    return refunded.minor === "0"
      ? "captured"
      : refunded.minor === amount.minor
        ? "refunded"
        : "requires-review"
  if (captured.minor !== "0" || refunded.minor !== "0") return "requires-review"
  switch (status) {
    case "CREATED":
      return "pending"
    case "AUTHORIZED":
      return "authorized"
    case "REJECTED":
    case "EXPIRED":
      return "failed"
    default:
      return "requires-review"
  }
}

export function createTabbyReader({
  secretKey,
  region = "global",
  sandboxOnly = false,
  fetcher = fetch,
}: {
  secretKey: string
  region?: keyof typeof PAYMENT_API
  sandboxOnly?: boolean
  fetcher?: typeof fetch
}): PaymentReader {
  if (!secretKey || /\s/.test(secretKey)) throw new Error("INVALID_TABBY_KEY")
  if (sandboxOnly && !/^sk_test_\S+$/.test(secretKey))
    throw new Error("INVALID_TABBY_SANDBOX_KEY")
  if (!Object.hasOwn(PAYMENT_API, region))
    throw new Error("INVALID_TABBY_REGION")
  const headers = { authorization: "Bearer " + secretKey }
  return {
    id: "tabby",
    async read(reference, signal) {
      if (!paymentUuid.test(reference))
        throw new Error("INVALID_TABBY_REFERENCE")
      const data = await lookup(
        fetcher,
        PAYMENT_API[region] + reference,
        headers,
        "TABBY",
        signal
      )
      if (
        !isRecord(data) ||
        data.id !== reference ||
        (sandboxOnly && data.is_test !== true) ||
        typeof data.status !== "string"
      )
        throw new Error("INVALID_TABBY_RESPONSE")
      const amount = parseMoney(data.amount, data.currency)
      const captured = transactionTotal(data.captures, amount.currency)
      const refunded = transactionTotal(data.refunds, amount.currency)
      return {
        provider: "tabby",
        reference,
        amount,
        captured,
        refunded,
        status: paymentStatus(data.status, amount, captured, refunded),
      }
    },
  }
}

export function createTabbySandboxCapture(
  input: Parameters<typeof createTabbyReader>[0]
): PaymentCaptureGateway {
  const { secretKey, region, fetcher = fetch } = input
  if (!/^sk_test_\S+$/.test(secretKey) || !region)
    throw new Error("TABBY_SANDBOX_CONFIGURATION_REQUIRED")
  const reader = createTabbyReader({ ...input, sandboxOnly: true })
  return {
    ...reader,
    async capture(reference, { total, shipping, tax }, signal) {
      if (!paymentUuid.test(reference))
        throw new Error("INVALID_TABBY_REFERENCE")
      if (
        !tabbyCurrencies.includes(total.currency) ||
        shipping.currency !== total.currency ||
        tax.currency !== total.currency
      )
        throw new Error("INVALID_TABBY_CAPTURE_CURRENCY")
      const response = await fetcher(
        PAYMENT_API[region] + reference + "/captures",
        {
          method: "POST",
          redirect: "error",
          cache: "no-store",
          signal,
          headers: {
            authorization: "Bearer " + secretKey,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            amount: decimalMoney(total),
            // Tabby uses reference_id as its capture idempotency key.
            reference_id: reference,
            shipping_amount: decimalMoney(shipping),
            tax_amount: decimalMoney(tax),
          }),
        }
      )
      if (!response.ok) throw new Error("TABBY_CAPTURE_UNCONFIRMED")
      await response.body?.cancel()
    },
  }
}
