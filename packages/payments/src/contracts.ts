import { moneyFromMinor, type Money } from "@workspace/money"

export type PaymentStatus =
  | "pending"
  | "authorized"
  | "captured"
  | "failed"
  | "refunded"
  | "requires-review"

export type PaymentObservation = {
  provider: string
  reference: string
  status: PaymentStatus
  amount: Money
  captured: Money
  refunded: Money
}

export type PaymentReader = {
  id: string
  read: (reference: string, signal?: AbortSignal) => Promise<PaymentObservation>
}

export function verifyPayment(
  expected: { provider: string; reference: string; amount: Money },
  observed: PaymentObservation
): PaymentStatus {
  const total = moneyFromMinor(
    expected.amount.minor,
    expected.amount.currency,
    expected.amount.scale
  )
  const amount = moneyFromMinor(
    observed.amount.minor,
    observed.amount.currency,
    observed.amount.scale
  )
  if (
    expected.provider !== observed.provider ||
    expected.reference !== observed.reference ||
    total.currency !== amount.currency ||
    total.minor !== amount.minor
  )
    throw new Error("PAYMENT_MISMATCH")

  const captured = moneyFromMinor(
    observed.captured.minor,
    observed.captured.currency,
    observed.captured.scale
  )
  const refunded = moneyFromMinor(
    observed.refunded.minor,
    observed.refunded.currency,
    observed.refunded.scale
  )
  if (
    captured.currency !== total.currency ||
    refunded.currency !== total.currency ||
    BigInt(captured.minor) > BigInt(total.minor) ||
    BigInt(refunded.minor) > BigInt(total.minor)
  )
    throw new Error("PAYMENT_MISMATCH")

  if (observed.status === "captured") {
    if (captured.minor !== total.minor || refunded.minor !== "0")
      return "requires-review"
  }
  return observed.status
}
