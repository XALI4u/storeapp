import {
  VARIANT_LIMITS,
  VARIANT_STATUSES,
  VariantError,
  type VariantInput,
  type OptionGroupView,
} from "./contracts.ts"
// UUID identity follows the catalog contract; names and translated labels never enter combination identity.
export const isVariantId = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
    value
  )
function record(value: unknown): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    throw new VariantError("invalid")
  return value as Record<string, unknown>
}
export function sortedSelections(selections: Record<string, string>) {
  return Object.entries(selections).sort(([a], [b]) => a.localeCompare(b, "en"))
}

export function validateVariant(
  input: unknown,
  itemId: string,
  groups: readonly OptionGroupView[]
): VariantInput & { combinationKey: string } {
  const raw = record(input)
  if (
    !isVariantId(itemId) ||
    Object.keys(raw).some(
      (key) => !["status", "sku", "selections"].includes(key)
    ) ||
    !VARIANT_STATUSES.includes(raw.status as VariantInput["status"])
  )
    throw new VariantError("invalid")
  const sku = validateSku(raw.sku)
  const selections = record(raw.selections)
  if (
    !groups.length ||
    groups.length !== Object.keys(selections).length ||
    new Set(groups.map((group) => group.id)).size !== groups.length
  )
    throw new VariantError("invalidSelection")
  const result: Record<string, string> = {}
  for (const group of groups) {
    const value = selections[group.id]
    if (
      group.itemId !== itemId ||
      !isVariantId(group.id) ||
      !isVariantId(value) ||
      !group.valueIds.includes(value)
    )
      throw new VariantError("invalidSelection")
    result[group.id] = value
  }
  const entries = sortedSelections(result)
  return {
    status: raw.status as VariantInput["status"],
    sku,
    selections: Object.fromEntries(entries),
    combinationKey: JSON.stringify(entries),
  }
}

export function validateLabels(
  input: unknown,
  locales: readonly string[],
  defaultLocale: string
) {
  const raw = record(input),
    result: Record<string, string> = {}
  if (Object.keys(raw).some((locale) => !locales.includes(locale)))
    throw new VariantError("invalid")
  for (const [locale, label] of Object.entries(raw)) {
    if (
      typeof label !== "string" ||
      label.length > VARIANT_LIMITS.name ||
      /[\u0000-\u001f\u007f]/.test(label)
    )
      throw new VariantError("invalid")
    const name = label.trim().normalize("NFC")
    if (!name) throw new VariantError("invalid")
    result[locale] = name
  }
  if (!Object.hasOwn(result, defaultLocale)) throw new VariantError("invalid")
  return result
}
export { record as variantRecord }

export function validateSku(value: unknown): string | null {
  let sku: string | null = null
  if (value !== null) {
    if (
      typeof value !== "string" ||
      value.length > VARIANT_LIMITS.sku ||
      /[\u0000-\u001f\u007f]/.test(value)
    )
      throw new VariantError("invalid")
    sku = value.trim().normalize("NFC")
    if (!sku || sku.length > VARIANT_LIMITS.sku)
      throw new VariantError("invalid")
  }
  return sku
}
