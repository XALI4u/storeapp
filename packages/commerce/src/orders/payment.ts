import { validateMoney, type Money } from "@workspace/commerce/money"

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

export type PaymentCaptureGateway = PaymentReader & {
  capture: (
    reference: string,
    amounts: { total: Money; shipping: Money; tax: Money },
    signal?: AbortSignal
  ) => Promise<void>
}

export class PaymentReferenceNotFound extends Error {
  constructor() {
    super("PAYMENT_REFERENCE_NOT_FOUND")
  }
}

export function verifyPayment(
  expected: { provider: string; reference: string; amount: Money },
  observed: PaymentObservation
): PaymentStatus {
  const total = validateMoney(expected.amount)
  const amount = validateMoney(observed.amount)
  if (
    expected.provider !== observed.provider ||
    expected.reference !== observed.reference ||
    total.currency !== amount.currency ||
    total.minor !== amount.minor
  )
    throw new Error("PAYMENT_MISMATCH")

  const captured = validateMoney(observed.captured)
  const refunded = validateMoney(observed.refunded)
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
