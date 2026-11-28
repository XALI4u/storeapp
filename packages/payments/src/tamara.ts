import "server-only"

import { parseMoney, type Money } from "@workspace/commerce/money"
import type { PaymentReader, PaymentStatus } from "./contracts.ts"
import { isRecord, lookup, paymentUuid } from "./lookup.ts"

// https://docs.tamara.co/reference/getorderdetails
const ORDER_API = {
  sandbox: "https://api-sandbox.tamara.co/orders/",
  production: "https://api.tamara.co/orders/",
} as const

function readAmount(value: unknown): Money {
  if (!isRecord(value) || typeof value.amount !== "number")
    throw new Error("INVALID_TAMARA_RESPONSE")
  const amount = parseMoney(String(value.amount), value.currency)
  if (BigInt(amount.minor) > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error("INVALID_TAMARA_RESPONSE")
  return amount
}

function paymentStatus(
  status: unknown,
  amount: Money,
  captured: Money,
  refunded: Money
): PaymentStatus {
  if (
    status === "fully_captured" &&
    captured.minor === amount.minor &&
    refunded.minor === "0"
  )
    return "captured"
  if (
    status === "fully_refunded" &&
    captured.minor === amount.minor &&
    refunded.minor === amount.minor
  )
    return "refunded"
  if (captured.minor !== "0" || refunded.minor !== "0") return "requires-review"
  switch (status) {
    case "new":
    case "approved":
      return "pending"
    case "authorised":
      return "authorized"
    case "canceled":
    case "declined":
    case "expired":
      return "failed"
    default:
      return "requires-review"
  }
}

export function createTamaraReader({
  apiToken,
  environment,
  fetcher = fetch,
}: {
  apiToken: string
  environment: keyof typeof ORDER_API
  fetcher?: typeof fetch
}): PaymentReader {
  if (!apiToken || /\s/.test(apiToken)) throw new Error("INVALID_TAMARA_TOKEN")
  if (!Object.hasOwn(ORDER_API, environment))
    throw new Error("INVALID_TAMARA_ENVIRONMENT")
  const endpoint = ORDER_API[environment]
  const headers = { authorization: "Bearer " + apiToken }
  return {
    id: "tamara",
    async read(reference, signal) {
      if (!paymentUuid.test(reference))
        throw new Error("INVALID_TAMARA_REFERENCE")
      const data = await lookup(
        fetcher,
        endpoint + reference,
        headers,
        "TAMARA",
        signal
      )
      if (
        !isRecord(data) ||
        data.order_id !== reference ||
        typeof data.status !== "string"
      )
        throw new Error("INVALID_TAMARA_RESPONSE")
      const amount = readAmount(data.total_amount)
      const captured = readAmount(data.captured_amount)
      const refunded = readAmount(data.refunded_amount)
      if (
        captured.currency !== amount.currency ||
        refunded.currency !== amount.currency
      )
        throw new Error("INVALID_TAMARA_RESPONSE")
      return {
        provider: "tamara",
        reference,
        amount,
        captured,
        refunded,
        status: paymentStatus(data.status, amount, captured, refunded),
      }
    },
  }
}
