import "server-only"

import {
  currencyScale,
  formatMoney,
  moneyFromMinor,
  type Money,
} from "@workspace/commerce/money"

// Frankfurter v2 reference rates, https://frankfurter.dev/#rate
const RATE_ENDPOINT = "https://api.frankfurter.dev/v2/rate/"
const DAY_MS = 86_400_000
// Covers weekend closures while dropping stale estimates after longer outages.
const MAX_RATE_AGE_DAYS = 4
const REQUEST_TIMEOUT_MS = 2_000

export async function fetchDisplayRate(
  base: string,
  quote: string,
  now: number,
  fetcher: typeof fetch = fetch
) {
  if (base === quote) return null
  try {
    currencyScale(base)
    currencyScale(quote)
    const response = await fetcher(`${RATE_ENDPOINT}${base}/${quote}`, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      redirect: "error",
    })
    if (!response.ok) return null
    const result: unknown = await response.json()
    if (
      !result ||
      typeof result !== "object" ||
      !("base" in result) ||
      result.base !== base ||
      !("quote" in result) ||
      result.quote !== quote ||
      !("rate" in result) ||
      typeof result.rate !== "number" ||
      !Number.isFinite(result.rate) ||
      result.rate <= 0 ||
      !("date" in result) ||
      typeof result.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(result.date)
    )
      return null
    const age = Math.floor(now / DAY_MS) - Date.parse(result.date) / DAY_MS
    const rate = String(result.rate)
    if (
      !Number.isFinite(age) ||
      age < 0 ||
      age > MAX_RATE_AGE_DAYS ||
      !/^\d+(?:\.\d+)?$/.test(rate)
    )
      return null
    return rate
  } catch {
    return null
  }
}

export function formatEstimate(
  money: Money | null,
  target: string | null,
  rate: string | null,
  locale: string
) {
  if (!money || !target || !rate || money.currency === target) return null
  try {
    const [whole, fraction = ""] = rate.split(".")
    const scale = currencyScale(target)
    const numerator =
      BigInt(money.minor) * BigInt(whole + fraction) * 10n ** BigInt(scale)
    const denominator = 10n ** BigInt(money.scale + fraction.length)
    const rounded = (numerator + denominator / 2n) / denominator
    return formatMoney(
      moneyFromMinor(rounded.toString(), target, scale),
      locale
    )
  } catch {
    return null
  }
}
