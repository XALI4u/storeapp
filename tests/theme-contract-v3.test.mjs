import assert from "node:assert/strict"
import test from "node:test"
import { createRequire } from "node:module"
import { mkdtemp, cp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import {
  defineTheme,
  validateThemeDefinition,
  validateThemeImplementation,
  defaultSettings,
  parseSettings,
  validateThemeForSite,
  isThemePageDisabled,
  ThemeValidationError,
} from "../packages/theme-contract/src/definition/index.ts"
import {
  registerTheme,
  checkRegisteredThemeForSite,
  validateThemeCatalog,
} from "../packages/themes/src/registration.ts"
import { createThemeLoader } from "../packages/themes/src/loader.ts"
import {
  definitionFixture,
  implementationFixture,
  siteFixture,
} from "./fixtures/theme-v3.mjs"

import {
  marketCurrencies,
  marketPreferenceLocation,
  mergeMarketChoices,
} from "../packages/theme-contract/src/market-preference.ts"

test("market controls use display currencies, preserve the selected market and merge pages by ID", () => {
  const first = { id: "sa", country: "SA", currency: "SAR", displayCurrencies: ["AED", "USD"] }
  const second = { id: "ae", country: "AE", currency: "AED", displayCurrencies: ["USD"] }
  const updated = { ...first, displayCurrencies: ["AED"] }

  assert.deepEqual(marketCurrencies(null, "USD"), [])
  assert.deepEqual(marketCurrencies(first, null), ["AED", "USD"])
  assert.deepEqual(marketCurrencies(first, "USD"), ["USD", "AED"])
  assert.deepEqual(mergeMarketChoices([first], [second, updated]), [updated, second])
})

test("changing market removes only the previous market query keys and preserves the anchor", () => {
  const original = "https://example.test/ar/p/item?market=sa&tag=A&currency=USD&tag=B&cursor=next#details"
  assert.equal(
    marketPreferenceLocation(original, ["market", "currency", "cursor"]),
    "https://example.test/ar/p/item?tag=A&tag=B#details"
  )
  assert.equal(marketPreferenceLocation(original, ["another-key"]), original)
})

test("subscription themes use direct checkout and omit the cart", () => {
  const definition = definitionFixture()
  definition.purchaseMode = "subscription"
  definition.pages.checkout = {
    ...definition.pages.home,
    slots: { offer: { source: "subscription-checkout", params: {}, renderer: "plans" } },
  }
  const site = {
    ...siteFixture(),
    pageIds: [...siteFixture().pageIds, "cart", "checkout"],
    availableSources: [...siteFixture().availableSources, "customer-cart", "customer-checkout", "subscription-checkout"],
    requiredSlots: { ...siteFixture().requiredSlots, cart: ["customer-cart"], checkout: ["customer-checkout"] },
  }
  const settings = defaultSettings(definition)
  assert.equal(validateThemeForSite(definition, site, settings).ok, true)
  assert.equal(isThemePageDisabled(definition, "cart"), true)
  definition.pages.checkout.slots.offer.source = "customer-checkout"
  assert.equal(validateThemeForSite(definition, site, settings).ok, false)
})

test("category bindings validate their source-specific arguments and resource requirements", () => {
  const definition = definitionFixture()
  definition.pages.home.bindings.category = { source: "category", params: {} }
  definition.pages.home.bindings.children = {
    source: "category-list",
    params: { parent: "current", pageId: "home", cursorQuery: "after" },
  }
  assert.equal(validateThemeDefinition(definition), definition)
  const requirements = {
    ...siteFixture(),
    availableSources: [
      ...siteFixture().availableSources,
      "category",
      "category-list",
    ],
    resources: { home: "category" },
  }
  assert.equal(
    validateThemeForSite(definition, requirements, defaultSettings(definition))
      .ok,
    true
  )
  assert.equal(
    validateThemeForSite(
      definition,
      { ...requirements, resources: {} },
      defaultSettings(definition)
    ).ok,
    false
  )
  definition.pages.home.bindings.children.params.filter = { $where: "bad" }
  assert.throws(() => validateThemeDefinition(definition), ThemeValidationError)
})

test("v3 definitions, settings and implementations keep authored values", () => {
  const definition = definitionFixture()
  assert.equal(defineTheme(definition), definition)
  const settings = defaultSettings(definition)
  assert.deepEqual(settings, {
    accent: "#123456",
    font: "body",
    hero: { kind: "asset", id: "hero" },
    "show-menu": true,
  })
  assert.notEqual(settings.hero, definition.settings.fields.hero.default)
  assert.equal(
    validateThemeImplementation(implementationFixture(definition)).definition,
    definition
  )
  assert.equal(
    validateThemeForSite(definition, siteFixture(), settings).ok,
    true
  )
  assert.deepEqual(
    parseSettings(definition, {
      ...settings,
      hero: { kind: "media", id: "test-media-id" },
    }).hero,
    { kind: "media", id: "test-media-id" }
  )
})

test("definition validation rejects bad schemas, private data, unsupported sources and resource references", () => {
  const invalid = [
    (d) => {
      d.contractVersion = 2
    },
    (d) => {
      d.minimumContractVersion = "3.1.0"
    },
    (d) => {
      d.id = "constructor"
    },
    (d) => {
      d.messages.en.strings.skip = ""
    },
    (d) => {
      delete d.messages.ar.strings.description
    },
    (d) => {
      d.categories.push({ ...d.categories[0] })
    },
    (d) => {
      d.pages.home.layoutId = "missing"
    },
    (d) => {
      d.pages.home.bindings.store.source = "customer-account"
    },
    (d) => {
      d.pages.home.bindings.store.params.query = "arbitrary-query"
    },
    (d) => {
      d.pages.home.metadata.title.field = "session"
    },
    (d) => {
      d.pages.home.metadata.title.binding = "missing"
    },
    (d) => {
      d.pages.account.slots.form.visibility = "show-menu"
    },
    (d) => {
      d.layouts.default.slots["customer-menu"].visibility = "accent"
    },
    (d) => {
      d.settings.fields.accent.default = "url(example)"
    },
    (d) => {
      d.settings.fields.accent.kind = "html"
    },
    (d) => {
      d.settings.fields.font.options = ["missing"]
    },
    (d) => {
      d.settings.fields.hero.default = { kind: "asset", id: "missing" }
    },
    (d) => {
      d.settings.fields.hero.default = { kind: "media", id: "store-specific" }
    },
    (d) => {
      d.settings.fields.hero.required = true
      d.settings.fields.hero.default = null
    },
    (d) => {
      d.assets.images.hero.src = "https://example.invalid/photo.png"
    },
    (d) => {
      d.assets.images.hero.src = "/%2e%2e/private"
    },
    (d) => {
      d.assets.images.hero.width = -1
    },
    (d) => {
      d.assets.fonts.body.locales.push("missing")
    },
    (d) => {
      d.settings.version = 1.5
    },
    (d) => {
      d.pages.home.metadata.title = () => "code"
    },
    (d) => {
      Object.defineProperty(d, "id", {
        enumerable: true,
        get() {
          throw new Error("Getter must never execute")
        },
      })
    },
    (d) => {
      d.extra = d
    },
  ]
  for (const mutate of invalid) {
    const definition = definitionFixture()
    mutate(definition)
    assert.throws(
      () => validateThemeDefinition(definition),
      ThemeValidationError,
      mutate.toString()
    )
  }
})

test("settings reject unknown or missing fields, CSS, unavailable fonts and bad image refs", () => {
  const definition = definitionFixture()
  const settings = defaultSettings(definition)
  for (const invalid of [
    null,
    [],
    {},
    { ...settings, extra: true },
    { ...settings, accent: "#fff" },
    { ...settings, font: "unbuilt" },
    { ...settings, "show-menu": "false" },
    { ...settings, hero: { kind: "media", id: "../private" } },
    {
      ...settings,
      hero: { kind: "media", id: "test", url: "https://example.invalid" },
    },
    { ...settings, hero: { kind: "asset", id: "missing" } },
  ])
    assert.throws(
      () => parseSettings(definition, invalid),
      ThemeValidationError
    )
  definition.settings.fields.hero.minWidth = 1000
  assert.throws(
    () => parseSettings(definition, settings),
    /IMAGE_DIMENSIONS_MISMATCH/
  )
})

test("activation detects missing pages, capabilities, languages and required flows independently of categories", () => {
  const definition = definitionFixture()
  const settings = defaultSettings(definition)
  const site = siteFixture()
  delete definition.pages.about
  definition.pages.account.slots = {}
  definition.assets.fonts.body.locales = ["en"]
  site.availableSources = site.availableSources.filter(
    (value) => value !== "store-profile"
  )
  site.locales.push("fr")
  const result = validateThemeForSite(definition, site, settings)
  assert.equal(result.ok, false)
  for (const code of [
    "MISSING_PAGE",
    "MISSING_REQUIRED_SLOT",
    "UNAVAILABLE_SOURCE",
    "UNSUPPORTED_LOCALE",
    "UNSUPPORTED_FONT_LOCALE",
  ])
    assert.ok(
      result.issues.some((issue) => issue.code === code),
      code
    )
  assert.equal(
    validateThemeForSite(definitionFixture(), siteFixture(), {
      ...settings,
      "show-menu": false,
    }).ok,
    true
  )
})

test("a request slot must declare a theme-owned renderer", () => {
  const definition = definitionFixture()
  delete definition.pages.login.slots.form.renderer
  assert.throws(() => validateThemeDefinition(definition), /MISSING_FIELD: .*\.renderer/)
})

test("renderer loading checks keys, fragment sources, fonts and matching catalog data", () => {
  const definition = definitionFixture()
  for (const mutate of [
    (t) => {
      delete t.pages.about
    },
    (t) => {
      t.pages.extra = () => null
    },
    (t) => {
      t.pages.home = "not a renderer"
    },
    (t) => {
      t.layouts.default = null
    },
    (t) => {
      t.definition.layouts.default.slots["customer-menu"].renderer = "menu"
    },
    (t) => {
      t.fragments.unused = { source: "customer-menu", render: () => null }
    },
    (t) => {
      delete t.fonts.body.ar
    },
    (t) => {
      t.fonts.body.ar.className = ""
    },
  ]) {
    const implementation = implementationFixture()
    mutate(implementation)
    assert.throws(
      () => validateThemeImplementation(implementation),
      ThemeValidationError
    )
  }
  const mismatch = implementationFixture()
  mismatch.definition.messages.en.name = "Different definition"
  assert.throws(
    () => validateThemeImplementation(mismatch, definition),
    /THEME_DEFINITION_MISMATCH/
  )
  const implementation = implementationFixture()
  implementation.definition.layouts.default.slots["customer-menu"].renderer =
    "menu"
  delete implementation.fragments["customer-menu"]
  implementation.fragments.menu = {
    source: "customer-account",
    render: () => null,
  }
  assert.throws(
    () => validateThemeImplementation(implementation),
    /INVALID_FRAGMENT_SOURCE/
  )
  implementation.fragments.menu.source = "customer-menu"
  assert.equal(validateThemeImplementation(implementation), implementation)
})

test("mixed catalog and loader preserve v2 behavior and reject activation for unsupported site pages", async () => {
  const require = createRequire(
    new URL("../apps/storefront/package.json", import.meta.url)
  )
  const ts = require("typescript")
  const { readFile } = await import("node:fs/promises")
  const fixture = await mkdtemp(
    path.join(tmpdir(), "storeapp-theme-v2-runtime-")
  )
  try {
    await symlink(
      path.resolve("apps/storefront/node_modules"),
      path.join(fixture, "node_modules"),
      "junction"
    )
    const source = await readFile(
      new URL("./fixtures/theme-contract-v2.tsx", import.meta.url),
      "utf8"
    )
    const compiled = ts.transpileModule(source, {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText
    const target = path.join(fixture, "legacy.mjs")
    await writeFile(target, compiled)
    const { theme: legacy } = await import(pathToFileURL(target).href)
    const old = registerTheme({
      manifest: legacy.manifest,
      defaultSettings: { accent: "#123456" },
    })
    const definition = definitionFixture()
    const next = registerTheme({ definition })
    const catalog = validateThemeCatalog([old, next])
    const load = createThemeLoader(catalog, {
      [legacy.manifest.id]: async () => ({ theme: legacy }),
      [definition.id]: async () => ({
        theme: implementationFixture(definition),
      }),
    })
    const loaded = await load(legacy.manifest.id)
    assert.equal(loaded.kind, "legacy")
    assert.equal(loaded.theme, legacy)
    const React = require("react")
    const { renderToStaticMarkup } = require("react-dom/server")
    const html = renderToStaticMarkup(
      React.createElement(loaded.theme.Home, {
        store: { name: "Actual store", locale: "en", direction: "ltr" },
        content: "Core content",
      })
    )
    assert.match(html, /<h1>Actual store<\/h1>Core content/)
    assert.equal((await load(definition.id)).kind, "defined")
    await assert.rejects(load("missing"), /UNKNOWN_THEME/)
    const site = {
      ...siteFixture(),
      locales: ["en"],
      pageIds: ["home", "login", "register", "account"],
    }
    assert.deepEqual(
      checkRegisteredThemeForSite(old, site, old.defaultSettings),
      []
    )
    assert.ok(
      checkRegisteredThemeForSite(
        old,
        { ...site, pageIds: [...site.pageIds, "about"] },
        old.defaultSettings
      ).some((issue) => issue.code === "MISSING_PAGE")
    )
    assert.throws(() => validateThemeCatalog([old, old]), /DUPLICATE_THEME/)
    assert.throws(
      () => registerTheme({ definition, manifest: legacy.manifest }),
      /AMBIGUOUS_THEME_DEFINITION/
    )
  } finally {
    assert.ok(
      path
        .resolve(fixture)
        .startsWith(path.resolve(tmpdir(), "storeapp-theme-v2-runtime-"))
    )
    await rm(fixture, { recursive: true, force: true })
  }
})

test("v3 consumer infers per-page bindings, slots and settings and refuses mismatched props", async () => {
  const require = createRequire(import.meta.url)
  const ts = require("typescript")
  const fixture = await mkdtemp(path.join(tmpdir(), "storeapp-v3-consumer-"))
  try {
    const source = path.join(fixture, "consumer.tsx")
    await cp(
      new URL("./fixtures/theme-contract-v3.tsx", import.meta.url),
      source
    )
    await symlink(
      path.resolve("themes/node_modules"),
      path.join(fixture, "node_modules"),
      "junction"
    )
    const program = ts.createProgram([source], {
      noEmit: true,
      strict: true,
      skipLibCheck: true,
      allowImportingTsExtensions: true,
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      target: ts.ScriptTarget.ES2022,
    })
    assert.deepEqual(
      ts
        .getPreEmitDiagnostics(program)
        .map((error) =>
          ts.flattenDiagnosticMessageText(error.messageText, "\n")
        ),
      []
    )
  } finally {
    assert.ok(
      path
        .resolve(fixture)
        .startsWith(path.resolve(tmpdir(), "storeapp-v3-consumer-"))
    )
    await rm(fixture, { recursive: true, force: true })
  }
})
