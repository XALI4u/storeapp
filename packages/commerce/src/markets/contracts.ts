export { REGION_CODES } from "./region-data.ts"
export const MARKET_CACHE_TAG = "store:markets"
export const MARKET_LIMITS = { name: 200, pageSize: 20 } as const
export const TAX_POLICIES = ["inclusive", "exclusive"] as const
export type TaxPolicy = (typeof TAX_POLICIES)[number]
export type MarketInput = {
  country: string
  currency: string
  displayCurrencies: readonly string[]
  taxPolicy: TaxPolicy
  enabled: boolean
  labels: Readonly<Record<string, string>>
}
export type MarketView = MarketInput & { id: string; revision: number }
export type PublicMarket = Omit<
  MarketView,
  "revision" | "labels" | "enabled"
> & { name: string }
export type MarketErrorCode =
  | "invalid"
  | "forbidden"
  | "conflict"
  | "duplicateCountry"
  | "inUse"
  | "notInitialized"
export class MarketError extends Error {
  readonly code: MarketErrorCode
  constructor(code: MarketErrorCode) {
    super(`MARKET_${code}`)
    this.name = "MarketError"
    this.code = code
  }
}
