import { CURRENCY_DIGITS } from "./currency-data.ts"
export { CURRENCY_DIGITS }
// Text and BigInt work is bounded independently of business price limits.
export const MONEY_INPUT_DIGITS = 128
export type Money = { currency: string; minor: string; scale: number }
export class MoneyError extends Error {
  constructor() {
    super("INVALID_MONEY")
    this.name = "MoneyError"
  }
}
export function currencyScale(currency: unknown): number {
  if (typeof currency !== "string" || !Object.hasOwn(CURRENCY_DIGITS, currency))
    throw new MoneyError()
  return CURRENCY_DIGITS[currency]!
}
export function moneyFromMinor(
  minor: unknown,
  currency: unknown,
  scale?: unknown
): Money {
  const precision = currencyScale(currency)
  if (
    (scale !== undefined && scale !== precision) ||
    typeof minor !== "string" ||
    minor.length > MONEY_INPUT_DIGITS ||
    !/^(0|[1-9][0-9]*)$/.test(minor)
  )
    throw new MoneyError()
  return { currency: currency as string, minor, scale: precision }
}
export function validateMoney({ minor, currency, scale }: Money): Money {
  return moneyFromMinor(minor, currency, scale)
}
export function parseMoney(decimal: unknown, currency: unknown): Money {
  const scale = currencyScale(currency)
  if (
    typeof decimal !== "string" ||
    decimal.length > MONEY_INPUT_DIGITS ||
    !/^\d+(?:\.\d+)?$/.test(decimal)
  )
    throw new MoneyError()
  const [whole, fraction = ""] = decimal.split(".")
  if (fraction.length > scale) throw new MoneyError()
  return moneyFromMinor(
    BigInt(whole! + fraction.padEnd(scale, "0")).toString(),
    currency
  )
}
export function decimalMoney(money: Money): string {
  const value = validateMoney(money)
  if (!value.scale) return value.minor
  const padded = value.minor.padStart(value.scale + 1, "0")
  return padded.slice(0, -value.scale) + "." + padded.slice(-value.scale)
}
export function formatMoney(money: Money, locale: string): string {
  const decimal = decimalMoney(money),
    [whole, fraction = ""] = decimal.split(".")
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: money.currency,
    minimumFractionDigits: money.scale,
    maximumFractionDigits: money.scale,
  })
  const digits = new Intl.NumberFormat(locale, { useGrouping: false })
  const localizedFraction = [...fraction]
    .map((digit) => digits.format(Number(digit)))
    .join("")
  return formatter
    .formatToParts(BigInt(whole!))
    .map((part) => (part.type === "fraction" ? localizedFraction : part.value))
    .join("")
}
