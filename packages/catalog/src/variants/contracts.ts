import { CONTENT_LIMITS } from "../content.ts"
// SKU is a merchant-entered textual identifier; its input budget uses the existing content-name budget.
export const VARIANT_LIMITS = {
  name: CONTENT_LIMITS.name,
  sku: CONTENT_LIMITS.name,
  pageSize: 20,
} as const
export const VARIANT_STATUSES = ["draft", "published", "archived"] as const
export type VariantStatus = (typeof VARIANT_STATUSES)[number]
export type OptionGroupView = {
  id: string
  itemId: string
  valueIds: readonly string[]
}
export type VariantInput = {
  status: VariantStatus
  sku: string | null
  selections: Readonly<Record<string, string>>
}
export type VariantView = VariantInput & {
  id: string
  itemId: string
  revision: number
  published: boolean
  choiceLabels?: readonly { group: Labels; value: Labels }[]
}
export type VariantErrorCode =
  | "invalid"
  | "invalidSelection"
  | "conflict"
  | "forbidden"
  | "duplicateCombination"
  | "duplicateSku"
  | "compositionLocked"
  | "inUse"
  | "notInitialized"
export class VariantError extends Error {
  readonly code: VariantErrorCode
  constructor(code: VariantErrorCode) {
    super(`VARIANT_${code}`)
    this.name = "VariantError"
    this.code = code
  }
}

export type Labels = Readonly<Record<string, string>>
export type OptionView = {
  id: string
  itemId: string
  groupId: string | null
  labels: Labels
  revision: number
}
export const PHYSICAL_MODES = ["ready", "made-to-order"] as const
export type PhysicalMode = (typeof PHYSICAL_MODES)[number]
export type OfferInput = {
  variantId: string | null
  status: VariantStatus
  mode: PhysicalMode
  labels: Labels
}
export type OfferView = OfferInput & {
  id: string
  itemId: string
  revision: number
  published: boolean
}
export type CatalogPage<T> = { items: T[]; next: string | null }
export type PublicConfiguration = {
  id: string
  choices: { groupId: string; valueId: string; group: string; value: string }[]
}
export type PublicPhysicalOffer = {
  id: string
  variantId: string | null
  name: string
  mode: PhysicalMode
}
