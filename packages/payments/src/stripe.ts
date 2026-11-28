import "server-only"

import { currencyScale, moneyFromMinor } from "@workspace/commerce/money"
import type { PaymentReader, PaymentStatus } from "./contracts.ts"
import { isRecord, lookup } from "./lookup.ts"

// https://docs.stripe.com/api/payment_intents/retrieve
const PAYMENT_API = "https://api.stripe.com/v1/payment_intents/"

// ISK and UGX retain two API decimals. MGA is zero-decimal in Stripe.
// https://docs.stripe.com/currencies#specify-amounts-in-api-requests
const ZERO_DECIMAL = new Set([
  "BIF",
  "CLP",
  "DJF",
  "GNF",
  "JPY",
  "KMF",
  "KRW",
  "MGA",
  "PYG",
  "RWF",
  "VND",
  "VUV",
  "XAF",
  "XOF",
  "XPF",
])

export function stripeMoney(value: unknown, currency: string) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new Error("INVALID_STRIPE_RESPONSE")
  const apiScale = ZERO_DECIMAL.has(currency) ? 0 : 2
  const scale = currencyScale(currency)
  const factor = 10n ** BigInt(Math.abs(scale - apiScale))
  const minor = BigInt(value)
  if (apiScale > scale && minor % factor !== 0n)
    throw new Error("INVALID_STRIPE_RESPONSE")
  return moneyFromMinor(
    (apiScale > scale ? minor / factor : minor * factor).toString(),
    currency
  )
}

export function stripeApiAmount(money: import("@workspace/commerce/money").Money) {
  const scale = ZERO_DECIMAL.has(money.currency) ? 0 : 2
  const factor = 10n ** BigInt(Math.abs(scale - money.scale))
  const minor = BigInt(money.minor)
  if (scale < money.scale && minor % factor !== 0n)
    throw new Error("INVALID_STRIPE_AMOUNT")
  const amount = Number(scale < money.scale ? minor / factor : minor * factor)
  if (!Number.isSafeInteger(amount) || amount <= 0)
    throw new Error("INVALID_STRIPE_AMOUNT")
  return amount
}

function paymentStatus(
  status: string,
  total: string,
  captured: string,
  refunded: string
): PaymentStatus {
  if (status === "succeeded" && captured === total)
    return refunded === "0"
      ? "captured"
      : refunded === total
        ? "refunded"
        : "requires-review"
  if (captured !== "0" || refunded !== "0") return "requires-review"
  switch (status) {
    case "requires_payment_method":
    case "requires_confirmation":
    case "requires_action":
    case "processing":
      return "pending"
    case "requires_capture":
      return "authorized"
    case "canceled":
      return "failed"
    default:
      return "requires-review"
  }
}

export function createStripeReader({
  secretKey,
  apiVersion,
  fetcher = fetch,
}: {
  secretKey: string
  apiVersion?: string
  fetcher?: typeof fetch
}): PaymentReader {
  const key = /^(?:sk|rk)_(test|live)_[a-zA-Z0-9_]+$/.exec(secretKey)
  if (!key) throw new Error("INVALID_STRIPE_KEY")
  if (
    apiVersion !== undefined &&
    !/^\d{4}-\d{2}-\d{2}(?:\.[a-z]+)?$/.test(apiVersion)
  )
    throw new Error("INVALID_STRIPE_VERSION")
  const headers: Record<string, string> = {
    authorization: "Bearer " + secretKey,
  }
  if (apiVersion) headers["Stripe-Version"] = apiVersion
  return {
    id: "stripe",
    async read(reference, signal) {
      if (!/^pi_[a-zA-Z0-9]+$/.test(reference))
        throw new Error("INVALID_STRIPE_REFERENCE")
      const data = await lookup(
        fetcher,
        PAYMENT_API + reference + "?expand%5B%5D=latest_charge",
        headers,
        "STRIPE",
        signal
      )
      if (
        !isRecord(data) ||
        data.object !== "payment_intent" ||
        data.id !== reference ||
        data.livemode !== (key[1] === "live") ||
        typeof data.status !== "string" ||
        typeof data.currency !== "string" ||
        !/^[a-z]{3}$/.test(data.currency)
      )
        throw new Error("INVALID_STRIPE_RESPONSE")

      const currency = data.currency.toUpperCase()
      const amount = stripeMoney(data.amount, currency)
      const captured = stripeMoney(data.amount_received, currency)
      const charge = data.latest_charge
      let refunded = moneyFromMinor("0", currency)
      if (charge !== null) {
        if (
          !isRecord(charge) ||
          charge.object !== "charge" ||
          charge.payment_intent !== reference ||
          charge.currency !== data.currency ||
          charge.amount_captured !== data.amount_received
        )
          throw new Error("INVALID_STRIPE_RESPONSE")
        refunded = stripeMoney(charge.amount_refunded, currency)
      } else if (captured.minor !== "0" || data.status === "succeeded") {
        throw new Error("INVALID_STRIPE_RESPONSE")
      }
      return {
        provider: "stripe",
        reference,
        amount,
        captured,
        refunded,
        status: paymentStatus(
          data.status,
          amount.minor,
          captured.minor,
          refunded.minor
        ),
      }
    },
  }
}
