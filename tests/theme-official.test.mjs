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
          assert.match(html, /--theme-accent:#123abc/)
          assert.match(html, new RegExp(`href="/${locale}/"`))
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
