import type { VariantChoice } from "../catalog/variants/contracts.ts"
import type { Money } from "@workspace/commerce/money"
import type { PublicMarket } from "@workspace/commerce/markets"
export const CART_LIMITS = { pageSize: 20, deliveryAddressLength: 512 } as const
export type CartErrorCode =
  | "unauthenticated"
  | "invalid"
  | "conflict"
  | "unavailable"
  | "marketConflict"
  | "notInitialized"
export class CartError extends Error {
  readonly code: CartErrorCode
  constructor(code: CartErrorCode) {
    super(`CART_${code}`)
    this.name = "CartError"
    this.code = code
  }
}
export type AddCartInput = {
  offerId: string
  marketId: string
  currency: string
  quantity: number
  operationId: string
}
export type CartLineView = {
  offerId: string
  quantity: number
  name: string | null
  productName: string | null
  choices: readonly VariantChoice[]
  unit: Money | null
  line: Money | null
  available: boolean
  requiresShipping?: boolean
}
export type CartView = {
  revision: number
  market: PublicMarket | null
  currency: string | null
  lines: CartLineView[]
  next: string | null
}
