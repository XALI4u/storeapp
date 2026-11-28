import { ThemeValidationError } from "./check.ts"
import { validateThemeDefinition } from "./definition.ts"
import { parseSettings } from "./settings.ts"
import type {
  SiteRequirements,
  ThemeDefinition,
  ValidationIssue,
  ValidationResult,
} from "./types.ts"

export function isThemePageDisabled(definition: ThemeDefinition, pageId: string) {
  return definition.purchaseMode === "subscription" && (
    pageId === "cart" ||
    ((pageId === "product" || pageId === "category") && !Object.hasOwn(definition.pages, pageId))
  )
}

export function validateThemeForSite(
  definition: ThemeDefinition,
  site: SiteRequirements,
  settings: unknown
): ValidationResult<ThemeDefinition> {
  try {
    validateThemeDefinition(definition)
    parseSettings(definition, settings)
  } catch (error) {
    if (error instanceof ThemeValidationError)
      return { ok: false, issues: error.issues }
    throw error
  }
  const issues: ValidationIssue[] = []
  const add = (code: string, path: string) => issues.push({ code, path })
  for (const locale of site.locales)
    if (!Object.hasOwn(definition.messages, locale))
      add("UNSUPPORTED_LOCALE", locale)
  const pageIds = new Set([...site.pageIds, ...Object.keys(site.requiredSlots)])
  if (definition.purchaseMode === "subscription" && definition.pages.cart)
    add("SUBSCRIPTION_CART_PAGE", "pages.cart")
  for (const pageId of pageIds) {
    if (isThemePageDisabled(definition, pageId)) continue
    const page = definition.pages[pageId]
    if (!page) {
      add("MISSING_PAGE", `pages.${pageId}`)
      continue
    }
    const layout = definition.layouts[page.layoutId]!
    for (const [kind, descriptor] of [
      ["pages", page],
      ["layouts", layout],
    ] as const) {
      const path = `${kind}.${kind === "pages" ? pageId : page.layoutId}`
      for (const [key, binding] of Object.entries(descriptor.bindings)) {
        if (!site.availableSources.includes(binding.source))
          add("UNAVAILABLE_SOURCE", `${path}.bindings.${key}`)
        if (
          (binding.source === "item" || binding.source === "item-commerce") &&
          site.resources?.[pageId] !== "item"
        )
          add("ITEM_RESOURCE_REQUIRED", `${path}.bindings.${key}`)
        if (binding.source === "item-list") {
          if (
            binding.params.category === "current" &&
            site.resources?.[pageId] !== "category"
          )
            add("CATEGORY_RESOURCE_REQUIRED", `${path}.bindings.${key}`)
          if (
            binding.params.pageId !== null &&
            site.resources?.[binding.params.pageId] !== "item"
          )
            add("ITEM_ROUTE_REQUIRED", `${path}.bindings.${key}`)
        }
        if (
          (binding.source === "category" ||
            (binding.source === "category-list" &&
              binding.params.parent === "current")) &&
          site.resources?.[pageId] !== "category"
        )
          add("CATEGORY_RESOURCE_REQUIRED", `${path}.bindings.${key}`)
        if (
          binding.source === "category-list" &&
          binding.params.pageId !== null &&
          site.resources?.[binding.params.pageId] !== "category"
        )
          add("CATEGORY_ROUTE_REQUIRED", `${path}.bindings.${key}`)
      }
      for (const [key, slot] of Object.entries(descriptor.slots))
        if (!site.availableSources.includes(slot.source))
          add("UNAVAILABLE_SOURCE", `${path}.slots.${key}`)
    }
    const slots = [...Object.values(page.slots), ...Object.values(layout.slots)]
    const required = pageId === "checkout" && definition.purchaseMode === "subscription"
      ? ["subscription-checkout"]
      : site.requiredSlots[pageId] ?? []
    for (const source of required)
      if (!slots.some((slot) => slot.source === source && !slot.visibility))
        add("MISSING_REQUIRED_SLOT", `pages.${pageId}.${source}`)
  }
  for (const [key, field] of Object.entries(definition.settings.fields)) {
    if (field.kind !== "font") continue
    // Every offered choice must be usable in every site's supported language.
    for (const option of field.options)
      for (const locale of site.locales)
        if (!definition.assets.fonts[option]!.locales.includes(locale))
          add("UNSUPPORTED_FONT_LOCALE", `settings.${key}.${option}.${locale}`)
  }
  return issues.length ? { ok: false, issues } : { ok: true, value: definition }
}
