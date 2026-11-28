import assert from "node:assert/strict"
import test from "node:test"
import { mkdtemp, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { createRequire } from "node:module"
import { definition as canvas } from "../packages/themes/src/canvas/manifest.ts"
import { builtinDefinitions } from "../packages/themes/src/builtins.ts"
import {
  storefrontSite as site,
  themeSiteRequirements as requirements,
} from "../packages/themes/src/site.ts"
import {
  registerTheme,
  parseRegisteredSettings,
  checkRegisteredThemeForSite,
} from "../packages/themes/src/registration.ts"
import { createThemeLoader } from "../packages/themes/src/loader.ts"
import {
  storefrontPaths,
  storefrontLocales,
} from "../packages/themes/src/storefront-policy.ts"
import { themeRuntime } from "./helpers/theme-runtime.mjs"

test("Canvas is the only bundled theme and renders its storefront and identity pages in both locales", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "storeapp-official-"))
  try {
    await symlink(
      path.resolve("apps/storefront/node_modules"),
      path.join(folder, "node_modules"),
      "junction"
    )
    const loadModule = themeRuntime(folder)
    const require = createRequire(
      new URL("../apps/storefront/package.json", import.meta.url)
    )
    const { createElement: h } = require("react")
    const { renderToStaticMarkup } = require("react-dom/server")
    const { ThemeView } = await loadModule(
      "apps/storefront/features/pages/theme-view.tsx"
    )
    const { PageNavigationProvider } = await loadModule(
      "packages/theme-contract/src/navigation.tsx"
    )
    assert.deepEqual(
      builtinDefinitions.map(({ id }) => id),
      [canvas.id]
    )
    const catalog = [registerTheme({ definition: canvas })]
    const loader = createThemeLoader(
      catalog,
      Object.fromEntries(
        catalog.map((entry) => [
          entry.definition.id,
          () =>
            loadModule(`packages/themes/src/${entry.definition.id}/theme.tsx`),
        ])
      )
    )
    for (const entry of catalog) {
      const { definition } = entry
      assert.equal(Object.hasOwn(definition, "contractVersion"), false)
      const stored = Object.freeze({
        ...entry.defaultSettings,
        accent: "#123abc",
      })
      const settings = parseRegisteredSettings(entry, stored)
      assert.deepEqual(settings, stored)
      assert.deepEqual(
        checkRegisteredThemeForSite(entry, requirements, stored),
        []
      )
      const loaded = await loader(definition.id)
      assert.equal(loaded.kind, "defined")
      for (const page of Object.values(definition.pages)) {
        assert.deepEqual(definition.layouts[page.layoutId].slots, {
          menu: {
            source: "customer-menu",
            params: {},
            visibility: "show-menu",
            renderer: "customer",
          },
          market: { source: "market-selector", params: {}, renderer: "market" },
        })
      }
      for (const locale of storefrontLocales) {
        for (const pageId of Object.keys(storefrontPaths)) {
          const html = renderToStaticMarkup(
            h(
              PageNavigationProvider,
              {
                site,
                locale,
                pathname: "/",
                options: storefrontLocales.map((value) => ({ value, label: value })),
                replace: () => {},
                localize: (href, language) => `/${language}${href}`,
              },
              h(ThemeView, {
                theme: loaded.theme,
                pageId,
                context: {
                  store: { name: "Stored merchant name" },
                  locale,
                  direction: locale === "ar" ? "rtl" : "ltr",
                  settings,
                  images: {},
                  params: {},
                  messages: definition.messages[locale].strings,
                },
                pageData: {
                  profile: { name: "Stored merchant name" },
                  categories: { items: [], next: null },
                  products: { items: [], next: null },
                },
                layoutSlots: { menu: h("span", null, "core-menu") },
                pageSlots: { form: h("form", { "data-core-flow": pageId }) },
              })
            )
          )
          assert.match(html, /role="combobox"/)
          if (pageId === "account") assert.equal(definition.pages.account.layoutId, "editorial")
          assert.match(html, /--theme-accent:#123abc/)
          assert.match(html, new RegExp(`href="/${locale}/?"`))
          assert.equal((html.match(/<main\b/g) ?? []).length, 1)
          if (pageId === "home") {
            assert.ok(
              html.includes(definition.messages[locale].strings.welcome)
            )
            assert.ok(html.includes("Stored merchant name"))
            assert.match(html, /core-menu/)
          } else {
            assert.ok(
              html.includes(definition.messages[locale].strings[pageId])
            )
            assert.match(html, new RegExp(`data-core-flow="${pageId}"`))
          }
        }
      }
    }
  } finally {
    assert.equal(path.dirname(folder), path.resolve(tmpdir()))
    assert.match(path.basename(folder), /^storeapp-official-/)
    await rm(folder, { recursive: true, force: true })
  }
})

test("Fihris renders its own request interfaces from the public contracts", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "storeapp-fihris-"))
  try {
    await symlink(
      path.resolve("apps/storefront/node_modules"),
      path.join(folder, "node_modules"),
      "junction"
    )
    const load = themeRuntime(folder)
    const { theme } = await load("themes/fihris/theme.tsx")
    const { PageNavigationProvider } = await load(
      "packages/theme-contract/src/navigation.tsx"
    )
    const require = createRequire(
      new URL("../apps/storefront/package.json", import.meta.url)
    )
    const { createElement: h } = require("react")
    const { renderToStaticMarkup } = require("react-dom/server")
    const entry = registerTheme({ definition: theme.definition })
    const themePages = Object.values(theme.definition.pages)

    for (const { slots } of [
      ...themePages,
      ...Object.values(theme.definition.layouts),
    ]) {
      for (const { renderer, source } of Object.values(slots)) {
        assert.equal(theme.fragments[renderer]?.source, source)
      }
    }
    const member = {
      status: "authenticated",
      revision: 1,
      next: null,
      lines: [
        {
          offerId: "offer",
          name: "Catalog fixture",
          quantity: 1,
          available: true,
          choices: [],
        },
      ],
      review: { lineCount: 1, unavailableCount: 0, subtotal: "10.00" },
    }
    const fixtures = {
      customer: [{ status: "guest" }, {}, /href="[^"]*login"/],
      region: [
        { market: null, currency: null, choices: [], next: null },
        {},
        /<dialog\b/,
      ],
      "sign-in": [
        { mode: "login", passwordPolicy: { minLength: 12, maxLength: 90 } },
        { authenticate: async () => ({}) },
        /name="identifier"/,
      ],
      "sign-up": [
        { mode: "register", passwordPolicy: { minLength: 12, maxLength: 90 } },
        { authenticate: async () => ({}) },
        /minLength="12"/i,
      ],
      profile: [
        { email: "contact@example.test", name: "Customer", username: null },
        { saveProfile: async () => ({}), signOut: async () => ({}) },
        /name="username"/,
      ],
      bag: [member, {}, /name="quantity"/],
      payment: [
        {
          ...member,
          payment: {
            providers: [{ id: "stripe", contactFields: [] }],
            delivery: "none",
            reviewedMinor: "1000",
            total: "10.00",
            tax: "0.00",
          },
        },
        {
          begin: async () => ({
            status: "hosted",
            url: "https://example.test",
          }),
        },
        /<option value="stripe"/,
      ],
    }
    for (const locale of storefrontLocales) {
      const context = {
        locale,
        direction: locale === "ar" ? "rtl" : "ltr",
        settings: entry.defaultSettings,
        messages: theme.definition.messages[locale].strings,
      }
      for (const [id, [data, actions, expected]] of Object.entries(fixtures)) {
        const markup = renderToStaticMarkup(
          h(
            PageNavigationProvider,
            {
              site,
              locale,
              pathname: "/",
              options: storefrontLocales.map((value) => ({ value, label: value })),
              replace: () => {},
              localize: (href, language) => `/${language}${href}`,
            },
            h(theme.fragments[id].render, { ...context, data, actions })
          )
        )
        assert.match(markup, expected, `${locale} · ${id}`)
      }
    }
  } finally {
    assert.match(path.basename(folder), /^storeapp-fihris-/)
    await rm(folder, { recursive: true, force: true })
  }
})
