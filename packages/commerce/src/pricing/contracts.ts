import type { Money } from "@workspace/commerce/money"
export const DEFAULT_PRICE_MARKET = "default"
export type StorePricingSettings = { country: string; currency: string }
export const PRICE_CACHE_TAG = "store:prices"
export const PRICE_LIMITS = { pageSize: 20, batchSize: 20 } as const
export type PriceInput = {
  offerId: string
  marketId: string
  currency: string
  decimal: string
  enabled: boolean
}
export type PriceView = {
  id: string
  offerId: string
  marketId: string
  money: Money
  enabled: boolean
  revision: number
}
export type PriceErrorCode =
  | "invalid"
  | "forbidden"
  | "conflict"
  | "duplicatePrice"
  | "notInitialized"
  | "invalidOffer"
  | "invalidMarket"
export class PriceError extends Error {
  readonly code: PriceErrorCode
  constructor(code: PriceErrorCode) {
    super(`PRICE_${code}`)
    this.name = "PriceError"
    this.code = code
  }
}
