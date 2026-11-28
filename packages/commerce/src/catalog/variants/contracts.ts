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
  choiceLabels?: readonly { groupId: string; group: Labels; value: Labels }[]
}
export type VariantErrorCode =
  | "invalid"
  | "missingDigitalFile"
  | "invalidSelection"
  | "conflict"
  | "forbidden"
  | "incompleteCombination"
  | "duplicateOption"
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
export const OFFER_MODES = [...PHYSICAL_MODES, "digital"] as const
export type OfferMode = (typeof OFFER_MODES)[number]
export type OfferInput = {
  variantId: string | null
  status: VariantStatus
  mode: OfferMode
  labels: Labels
}
export type OfferView = OfferInput & {
  id: string
  itemId: string
  revision: number
  published: boolean
}
export type CatalogPage<T> = { items: T[]; next: string | null }
export type VariantChoice = { groupId: string; valueId: string; group: string; value: string }
export type PublicConfiguration = {
  id: string
  choices: VariantChoice[]
}
export type PublicOffer = {
  id: string
  variantId: string | null
  name: string
  mode: OfferMode
}
export type PublicPhysicalOffer = Omit<PublicOffer, "mode"> & { mode: PhysicalMode }
export type OptionBlueprint = {
  groups: { labels: Labels; values: Labels[]; selected: number | null }[]
}
export type LibraryEntry = OptionBlueprint & { id: string }
