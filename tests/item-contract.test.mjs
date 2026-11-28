import assert from "node:assert/strict"
import test from "node:test"
import { definitionFixture, siteFixture } from "./fixtures/theme-v3.mjs"
import {
  validateThemeDefinition,
  validateThemeForSite,
  defaultSettings,
  ThemeValidationError,
} from "../packages/theme-contract/src/definition/index.ts"
test("account cart and checkout are private request sources and cannot become public bindings", () => {
  const definition = definitionFixture()
  definition.pages.home.slots.cart = { source: "customer-cart", params: {}, renderer: "cart" }
  definition.pages.home.slots.checkout = {
    source: "customer-checkout",
    params: {},
    renderer: "checkout",
  }
  validateThemeDefinition(definition)
  const site = siteFixture()
  assert.equal(
    validateThemeForSite(definition, site, defaultSettings(definition)).ok,
    false
  )
  const capable = {
    ...site,
    availableSources: [
      ...site.availableSources,
      "customer-cart",
      "customer-checkout",
    ],
  }
  assert.equal(
    validateThemeForSite(definition, capable, defaultSettings(definition)).ok,
    true
  )
  definition.pages.home.bindings.cart = { source: "customer-cart", params: {} }
  assert.throws(() => validateThemeDefinition(definition), ThemeValidationError)
})
test("item bindings enforce their own params, resource and destination rather than category semantics", () => {
  const definition = definitionFixture()
  definition.pages.home.bindings.item = { source: "item", params: {} }
  definition.pages.home.bindings.products = {
    source: "item-list",
    params: { category: "all", pageId: "home", cursorQuery: "products-after" },
  }
  validateThemeDefinition(definition)
  const site = {
    ...siteFixture(),
    availableSources: [...siteFixture().availableSources, "item", "item-list"],
    resources: { home: "item" },
  }
  assert.equal(
    validateThemeForSite(definition, site, defaultSettings(definition)).ok,
    true
  )
  assert.equal(
    validateThemeForSite(
      definition,
      { ...site, resources: { home: "category" } },
      defaultSettings(definition)
    ).ok,
    false
  )
  definition.pages.home.bindings.products.params.category = "current"
  assert.equal(
    validateThemeForSite(definition, site, defaultSettings(definition)).ok,
    false
  )
  definition.pages.home.bindings.products.params.filter = { $where: "bad" }
  assert.throws(() => validateThemeDefinition(definition), ThemeValidationError)
})

test("commerce data requires an item resource and distinct known query parameters", () => {
  const definition = definitionFixture()
  definition.pages.home.bindings.commerce = {
    source: "item-commerce",
    params: {
      variantQuery: "variant",
      variantsCursorQuery: "variants-after",
      offersCursorQuery: "offers-after",
    },
  }
  validateThemeDefinition(definition)
  const site = {
    ...siteFixture(),
    availableSources: [...siteFixture().availableSources, "item-commerce"],
    resources: { home: "item" },
  }
  assert.equal(
    validateThemeForSite(definition, site, defaultSettings(definition)).ok,
    true
  )
  assert.equal(
    validateThemeForSite(
      definition,
      { ...site, resources: { home: "category" } },
      defaultSettings(definition)
    ).ok,
    false
  )
  definition.pages.home.bindings.commerce.params.offersCursorQuery = "variant"
  assert.throws(() => validateThemeDefinition(definition), ThemeValidationError)
})
