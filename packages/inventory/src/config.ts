const DEFAULT_HOLD_MINUTES = 30
const MINUTE_MS = 60_000

export function readStockHoldWindow(
  env: Readonly<Record<string, string | undefined>>
) {
  const input = env.CHECKOUT_STOCK_HOLD_MINUTES
  const minutes = input === undefined ? DEFAULT_HOLD_MINUTES : Number(input)
  const milliseconds = minutes * MINUTE_MS
  if (
    (input !== undefined && !/^\d+$/.test(input)) ||
    !Number.isSafeInteger(milliseconds) ||
    minutes <= 0
  )
    throw new Error("INVALID_CHECKOUT_STOCK_HOLD_MINUTES")
  return milliseconds
}
