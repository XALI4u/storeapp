import assert from "node:assert/strict"
import test from "node:test"
import { mkdtemp, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { createRequire } from "node:module"
import { definition as classic } from "../packages/themes/src/classic/manifest.ts"
import { definition as studio } from "../packages/themes/src/studio/manifest.ts"
import {
  registerTheme,
  parseRegisteredSettings,
  checkRegisteredThemeForSite,
} from "../packages/themes/src/registration.ts"
import { createThemeLoader } from "../packages/themes/src/loader.ts"
import {
  compileSite,
  legacySite,
} from "../packages/theme-contract/src/routing/index.ts"
import {
  storefrontPaths,
  privatePages,
  storefrontLocales,
} from "../packages/themes/src/storefront-policy.ts"
import { themeRuntime } from "./helpers/theme-runtime.mjs"

test("official definitions retain saved accent and render distinct layouts and all core pages in both locales", async () => {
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
    const site = compileSite(legacySite(storefrontPaths, privatePages), {
      locales: storefrontLocales,
      requiredPages: Object.keys(storefrontPaths),
      privatePages,
      rootPageId: "home",
      reservedPaths: [],
      reservedPrefixes: [],
      redirectQueryKeys: [],
    })
    const requirements = {
      pageIds: Object.keys(storefrontPaths),
      locales: storefrontLocales,
      availableSources: [
        "store-profile",
        "customer-menu",
        "customer-login",
        "customer-register",
        "customer-account",
      ],
      requiredSlots: {
        login: ["customer-login"],
        register: ["customer-register"],
        account: ["customer-account"],
      },
    }
    const catalog = [classic, studio].map((definition) =>
      registerTheme({ definition })
    )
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
    const htmlByTheme = {}
    for (const entry of catalog) {
      const { definition } = entry
      assert.equal(Object.hasOwn(definition, "contractVersion"), false)
      const stored = Object.freeze({ accent: "#123abc" })
      const settings = parseRegisteredSettings(entry, stored)
      assert.deepEqual(settings, stored)
      assert.deepEqual(
        checkRegisteredThemeForSite(entry, requirements, stored),
        []
      )
      const loaded = await loader(definition.id)
      assert.equal(loaded.kind, "defined")
      for (const locale of storefrontLocales) {
        for (const pageId of Object.keys(storefrontPaths)) {
          const html = renderToStaticMarkup(
            h(
              PageNavigationProvider,
              {
                site,
                Link: ({ href, locale, ...props }) =>
                  h("a", { ...props, href: `/${locale}${href}` }),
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
                layoutSlots: { menu: h("span", null, "core-menu") },
                pageSlots: { form: h("form", { "data-core-flow": pageId }) },
              })
            )
          )
          assert.match(html, /--theme-accent:#123abc/)
          assert.match(html, /core-menu/)
          assert.match(html, new RegExp(`href="/${locale}/"`))
          assert.equal((html.match(/<main\b/g) ?? []).length, 1)
          if (pageId === "home") {
            assert.ok(
              html.includes(definition.messages[locale].strings.welcome)
            )
            assert.ok(html.includes("Stored merchant name"))
            htmlByTheme[definition.id] = html
          } else {
            assert.ok(
              html.includes(definition.messages[locale].strings[pageId])
            )
            assert.match(html, new RegExp(`data-core-flow="${pageId}"`))
          }
        }
      }
    }
    assert.match(htmlByTheme.studio, /md:grid-cols-\[minmax\(14rem,1fr\)_3fr\]/)
    assert.doesNotMatch(htmlByTheme.classic, /md:grid-cols/)
    assert.notEqual(
      classic.layouts.default.mainClassName,
      studio.layouts.default.mainClassName
    )
  } finally {
    assert.equal(path.dirname(folder), path.resolve(tmpdir()))
    assert.match(path.basename(folder), /^storeapp-official-/)
    await rm(folder, { recursive: true, force: true })
  }
})
