import {
  fail,
  id,
  keys,
  namedRecord,
  positive,
  record,
  serializable,
  text,
} from "./check.ts"
import { defaultSettings, parseImageRef } from "./settings.ts"
import type { ThemeDefinition } from "./types.ts"

export const REQUEST_SOURCES = [
  "customer-menu",
  "customer-account",
  "customer-login",
  "customer-register",
  "customer-cart",
  "customer-checkout",
  "subscription-checkout",
  "market-selector",
] as const

export function validateThemeDefinition(value: unknown): ThemeDefinition {
  serializable(value, "definition")
  const data = record(value, "definition")
  keys(
    data,
    ["id", "messages", "categories", "settings", "pages", "layouts", "assets"],
    ["purchaseMode"],
    "definition"
  )
  if (data.purchaseMode !== undefined && data.purchaseMode !== "subscription")
    fail("INVALID_PURCHASE_MODE", "purchaseMode")
  id(data.id, "id")
  const messages = record(data.messages, "messages")
  if (!Object.keys(messages).length) fail("MISSING_LANGUAGES", "messages")
  for (const [locale, raw] of Object.entries(messages)) {
    if (!/^[a-zA-Z]+(?:-[a-zA-Z0-9]+)*$/.test(locale))
      fail("INVALID_LOCALE", `messages.${locale}`)
    const message = record(raw, `messages.${locale}`)
    keys(message, ["name", "description", "strings"], [], `messages.${locale}`)
    text(message.name, `messages.${locale}.name`)
    text(message.description, `messages.${locale}.description`)
    for (const [key, entry] of Object.entries(
      namedRecord(message.strings, `messages.${locale}.strings`)
    ))
      text(entry, `messages.${locale}.strings.${key}`)
  }
  const messageKeys = new Set<string>()
  const messageKey = (key: unknown, path: string) => {
    id(key, path)
    messageKeys.add(key)
  }
  if (!Array.isArray(data.categories)) fail("INVALID_CATEGORIES", "categories")
  const categoryIds = new Set<string>()
  for (const raw of data.categories) {
    const category = record(raw, "categories")
    keys(category, ["id", "labelKey"], [], "categories")
    id(category.id, "categories.id")
    if (categoryIds.has(category.id))
      fail("DUPLICATE_CATEGORY", `categories.${category.id}`)
    categoryIds.add(category.id)
    messageKey(category.labelKey, `categories.${category.id}.labelKey`)
  }
  const assets = record(data.assets, "assets")
  keys(assets, ["images", "fonts"], [], "assets")
  const images = namedRecord(assets.images, "assets.images")
  const fonts = namedRecord(assets.fonts, "assets.fonts")
  for (const [key, raw] of Object.entries(images)) {
    const path = `assets.images.${key}`
    const asset = record(raw, path)
    keys(asset, ["src", "width", "height"], [], path)
    text(asset.src, `${path}.src`)
    let decoded: string
    try {
      decoded = decodeURIComponent(asset.src)
    } catch {
      fail("INVALID_ASSET_PATH", `${path}.src`)
    }
    if (
      !decoded.startsWith("/") ||
      decoded.startsWith("//") ||
      /[\\?#\u0000-\u0020]/.test(decoded) ||
      decoded.split("/").some((part) => part === "." || part === "..")
    )
      fail("INVALID_ASSET_PATH", `${path}.src`)
    positive(asset.width, `${path}.width`, true)
    positive(asset.height, `${path}.height`, true)
  }
  for (const [key, raw] of Object.entries(fonts)) {
    const path = `assets.fonts.${key}`
    const font = record(raw, path)
    keys(font, ["labelKey", "locales"], [], path)
    messageKey(font.labelKey, `${path}.labelKey`)
    if (
      !Array.isArray(font.locales) ||
      !font.locales.length ||
      new Set(font.locales).size !== font.locales.length
    )
      fail("INVALID_FONT_LOCALES", path)
    for (const locale of font.locales)
      if (typeof locale !== "string" || !Object.hasOwn(messages, locale))
        fail("UNKNOWN_FONT_LOCALE", path)
  }
  const settings = record(data.settings, "settings")
  keys(settings, ["fields"], [], "settings")
  const fields = namedRecord(settings.fields, "settings.fields")
  for (const [key, raw] of Object.entries(fields)) {
    const path = `settings.fields.${key}`
    const field = record(raw, path)
    const base = ["kind", "labelKey", "default"]
    const optional = ["descriptionKey"]
    messageKey(field.labelKey, `${path}.labelKey`)
    if (field.descriptionKey !== undefined)
      messageKey(field.descriptionKey, `${path}.descriptionKey`)
    switch (field.kind) {
      case "color":
        keys(field, base, optional, path)
        break
      case "visibility":
        keys(field, [...base, "component"], optional, path)
        id(field.component, `${path}.component`)
        break
      case "font":
        keys(field, [...base, "options"], optional, path)
        if (
          !Array.isArray(field.options) ||
          !field.options.length ||
          new Set(field.options).size !== field.options.length
        )
          fail("INVALID_FONT_OPTIONS", path)
        for (const option of field.options)
          if (typeof option !== "string" || !Object.hasOwn(fonts, option))
            fail("UNKNOWN_FONT", path)
        break
      case "image": {
        keys(
          field,
          [...base, "required", "alt"],
          [...optional, "minWidth", "minHeight", "aspectRatio"],
          path
        )
        if (typeof field.required !== "boolean")
          fail("INVALID_IMAGE_POLICY", path)
        const alt = record(field.alt, `${path}.alt`)
        if (alt.kind === "decorative") keys(alt, ["kind"], [], `${path}.alt`)
        else if (alt.kind === "message") {
          keys(alt, ["kind", "key"], [], `${path}.alt`)
          messageKey(alt.key, `${path}.alt.key`)
        } else fail("INVALID_IMAGE_ALT", `${path}.alt`)
        for (const dimension of ["minWidth", "minHeight", "aspectRatio"])
          if (field[dimension] !== undefined)
            positive(
              field[dimension],
              `${path}.${dimension}`,
              dimension !== "aspectRatio"
            )
        if (
          field.default !== null &&
          parseImageRef(field.default, `${path}.default`).kind === "media"
        )
          fail("MEDIA_DEFAULT_NOT_PORTABLE", `${path}.default`)
        break
      }
      default:
        fail("UNKNOWN_SETTING_KIND", path)
    }
  }
  const bindings = (value: unknown, path: string) => {
    const entries = namedRecord(value, path)
    for (const [key, raw] of Object.entries(entries)) {
      const entryPath = `${path}.${key}`
      const binding = record(raw, entryPath)
      keys(binding, ["source", "params"], [], entryPath)
      if (binding.source === "item-commerce") {
        const params = record(binding.params, `${entryPath}.params`)
        keys(
          params,
          ["variantQuery", "variantsCursorQuery", "offersCursorQuery"],
          ["marketQuery", "currencyQuery", "marketsCursorQuery", "offerMode"],
          `${entryPath}.params`
        )
        const { offerMode, ...queries } = params
        if (offerMode !== undefined && offerMode !== "digital")
          fail("INVALID_OFFER_MODE", entryPath)
        for (const name of Object.keys(queries))
          id(params[name], `${entryPath}.params.${name}`)
        const marketKeys = [
          "marketQuery",
          "currencyQuery",
          "marketsCursorQuery",
        ]
        if (
          marketKeys.some((key) => Object.hasOwn(params, key)) &&
          !marketKeys.every((key) => Object.hasOwn(params, key))
        )
          fail("INCOMPLETE_MARKET_QUERIES", entryPath)
        if (new Set(Object.values(queries)).size !== Object.keys(queries).length)
          fail("DUPLICATE_COMMERCE_QUERY", entryPath)
        continue
      }
      if (binding.source === "item-list") {
        const params = record(binding.params, `${entryPath}.params`)
        keys(
          params,
          ["category", "pageId"],
          ["cursorQuery", "offerMode"],
          `${entryPath}.params`
        )
        if (params.category !== "all" && params.category !== "current")
          fail("INVALID_ITEM_CATEGORY", entryPath)
        if (params.offerMode !== undefined && params.offerMode !== "digital")
          fail("INVALID_OFFER_MODE", entryPath)
        if (params.pageId !== null)
          id(params.pageId, `${entryPath}.params.pageId`)
        if (params.cursorQuery !== undefined)
          id(params.cursorQuery, `${entryPath}.params.cursorQuery`)
        continue
      }
      if (binding.source === "category-list") {
        const params = record(binding.params, `${entryPath}.params`)
        keys(
          params,
          ["parent", "pageId"],
          ["cursorQuery"],
          `${entryPath}.params`
        )
        if (params.parent !== "root" && params.parent !== "current")
          fail("INVALID_CATEGORY_PARENT", entryPath)
        if (params.pageId !== null)
          id(params.pageId, `${entryPath}.params.pageId`)
        if (params.cursorQuery !== undefined)
          id(params.cursorQuery, `${entryPath}.params.cursorQuery`)
        continue
      }
      if (
        binding.source !== "store-profile" &&
        binding.source !== "category" &&
        binding.source !== "item"
      )
        fail("UNKNOWN_PUBLIC_SOURCE", entryPath)
      keys(
        record(binding.params, `${entryPath}.params`),
        [],
        [],
        `${entryPath}.params`
      )
    }
    return entries
  }
  const slots = (value: unknown, path: string) => {
    for (const [key, raw] of Object.entries(namedRecord(value, path))) {
      const entryPath = `${path}.${key}`
      const slot = record(raw, entryPath)
      keys(slot, ["source", "params", "renderer"], ["visibility"], entryPath)
      if (!REQUEST_SOURCES.some((source) => source === slot.source))
        fail("UNKNOWN_REQUEST_SOURCE", entryPath)
      keys(
        record(slot.params, `${entryPath}.params`),
        [],
        [],
        `${entryPath}.params`
      )
      id(slot.renderer, `${entryPath}.renderer`)
      if (slot.visibility !== undefined) {
        id(slot.visibility, `${entryPath}.visibility`)
        const field = fields[slot.visibility]
        if (!field || record(field, entryPath).kind !== "visibility")
          fail("INVALID_VISIBILITY_FIELD", entryPath)
        // Current identity flows are required. Only the navigation menu is optional.
        if (slot.source !== "customer-menu")
          fail("REQUIRED_SLOT_HIDDEN", entryPath)
      }
    }
  }
  const layouts = namedRecord(data.layouts, "layouts")
  if (!Object.keys(layouts).length) fail("MISSING_LAYOUTS", "layouts")
  for (const [key, raw] of Object.entries(layouts)) {
    const path = `layouts.${key}`
    const layout = record(raw, path)
    keys(layout, ["bindings", "slots"], [], path)
    bindings(layout.bindings, `${path}.bindings`)
    slots(layout.slots, `${path}.slots`)
  }
  const pages = namedRecord(data.pages, "pages")
  if (!Object.keys(pages).length) fail("MISSING_PAGES", "pages")
  for (const [key, raw] of Object.entries(pages)) {
    const path = `pages.${key}`
    const page = record(raw, path)
    keys(page, ["layoutId", "bindings", "slots", "metadata"], [], path)
    id(page.layoutId, `${path}.layoutId`)
    if (!Object.hasOwn(layouts, page.layoutId)) fail("UNKNOWN_LAYOUT", path)
    const sources = bindings(page.bindings, `${path}.bindings`)
    slots(page.slots, `${path}.slots`)
    const metadata = record(page.metadata, `${path}.metadata`)
    keys(metadata, ["title", "description"], ["image"], `${path}.metadata`)
    for (const name of ["title", "description"]) {
      const sourcePath = `${path}.metadata.${name}`
      const source = record(metadata[name], sourcePath)
      if (source.kind === "message") {
        keys(source, ["kind", "key"], [], sourcePath)
        messageKey(source.key, `${sourcePath}.key`)
      } else if (source.kind === "data") {
        keys(source, ["kind", "binding", "field"], [], sourcePath)
        id(source.binding, `${sourcePath}.binding`)
        if (
          !Object.hasOwn(sources, source.binding) ||
          source.field !== "name" ||
          record(sources[source.binding as string], sourcePath).source ===
            "item-commerce" ||
          record(sources[source.binding as string], sourcePath).source ===
            "item-list" ||
          record(sources[source.binding as string], sourcePath).source ===
            "category-list"
        )
          fail("INVALID_METADATA_SOURCE", sourcePath)
      } else fail("INVALID_METADATA_SOURCE", sourcePath)
    }
    if (metadata.image !== undefined) {
      const ref = parseImageRef(metadata.image, `${path}.metadata.image`)
      if (ref.kind !== "asset" || !Object.hasOwn(images, ref.id))
        fail("UNKNOWN_IMAGE_ASSET", `${path}.metadata.image`)
    }
  }
  for (const [locale, message] of Object.entries(messages))
    for (const key of messageKeys)
      if (!Object.hasOwn(record(message, locale).strings as object, key))
        fail("MISSING_TRANSLATION", `messages.${locale}.strings.${key}`)
  const definition = value as ThemeDefinition
  defaultSettings(definition)
  return definition
}

export function defineTheme<const D extends ThemeDefinition>(definition: D): D {
  validateThemeDefinition(definition)
  return definition
}
