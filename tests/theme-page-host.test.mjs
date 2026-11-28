import assert from "node:assert/strict"
import test from "node:test"
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  symlink,
  rm,
} from "node:fs/promises"
import path from "node:path"
import { tmpdir } from "node:os"
import { pathToFileURL } from "node:url"
import { createRequire } from "node:module"
import {
  compileSite,
  pageHref,
  resolveSiteRoute,
  decodePathname,
} from "../packages/theme-contract/src/routing/index.ts"
import {
  defaultSettings,
  validateThemeImplementation,
} from "../packages/theme-contract/src/definition/index.ts"
import { registerTheme } from "../packages/themes/src/registration.ts"
import {
  definitionFixture,
  implementationFixture,
} from "./fixtures/theme-v3.mjs"
import { syncThemes } from "../scripts/themes.mjs"

const require = createRequire(
  new URL("../apps/storefront/package.json", import.meta.url)
)
const ts = require("typescript")
const { createElement: h } = require("react")
const { renderToStaticMarkup } = require("react-dom/server")

test("an authored nested page renders through the core v3 composer in both languages without app route files", async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), "storeapp-page-host-"))
  try {
    await symlink(
      path.resolve("apps/storefront/node_modules"),
      path.join(workspace, "node_modules"),
      "junction"
    )
    const compile = async (source, target) => {
      const text = (await readFile(source, "utf8")).replace(
        '"./view-data"',
        '"./view-data.mjs"'
      )
      await writeFile(
        path.join(workspace, target),
        ts.transpileModule(text, {
          compilerOptions: {
            module: ts.ModuleKind.ESNext,
            target: ts.ScriptTarget.ESNext,
            jsx: ts.JsxEmit.ReactJSX,
          },
        }).outputText
      )
      return import(pathToFileURL(path.join(workspace, target)).href)
    }
    const { themeImages, publicBindings, metadataText } = await compile(
      "apps/storefront/features/pages/view-data.ts",
      "view-data.mjs"
    )
    const { ThemeView } = await compile(
      "apps/storefront/features/pages/theme-view.tsx",
      "view.mjs"
    )
    const { presentationSnapshot } = await compile(
      "apps/storefront/server/presentation-snapshot.ts",
      "snapshot.mjs"
    )
    const definition = definitionFixture("authored")
    definition.pages.story = structuredClone(definition.pages.about)
    definition.layouts.editorial = { ...definition.layouts.default, slots: {} }
    definition.pages.story.layoutId = "editorial"
    definition.pages.story.metadata.title = { kind: "message", key: "title" }
    definition.messages.en.strings.title = "Our story"
    definition.messages.ar.strings.title = "قصتنا"
    const implementation = implementationFixture(definition)
    const authoredSite = {
      routes: {
        home: { path: "/", indexing: "index" },
        story: {
          path: "/company/stories/:slug",
          localizedPaths: { ar: "/الشركة/قصص/:slug" },
          indexing: "index",
        },
      },
      redirects: [],
    }
    await mkdir(path.join(workspace, "themes/authored"), { recursive: true })
    await writeFile(
      path.join(workspace, "themes/site.ts"),
      `export const site = ${JSON.stringify(authoredSite)} as const`
    )
    await writeFile(
      path.join(workspace, "themes/authored/manifest.ts"),
      `export const definition = ${JSON.stringify(definition)} as const`
    )
    await writeFile(
      path.join(workspace, "themes/authored/theme.tsx"),
      `export function Story({ messages, data, params }) {
        return <article><h1>{messages.title}</h1><p>{data.store.name}</p><p>{params.slug}</p></article>
      }
      export function Editorial({ content }) {
        return <section data-layout="editorial"><a href="#store-content">Skip</a><main id="store-content">{content}</main></section>
      }`
    )
    await writeFile(path.join(workspace, "themes/authored/styles.css"), "")
    await syncThemes(workspace)
    const { Story, Editorial } = await compile(
      path.join(workspace, "themes/authored/theme.tsx"),
      "themes/authored/compiled.mjs"
    )
    implementation.pages.story = Story
    implementation.layouts.editorial = Editorial
    validateThemeImplementation(implementation)
    const generated = await import(
      pathToFileURL(
        path.join(workspace, "packages/themes/src/generated/site.ts")
      ).href
    )
    const site = compileSite(generated.authoredSite, {
      locales: ["en", "ar"],
      requiredPages: ["home"],
      privatePages: [],
      rootPageId: "home",
      reservedPrefixes: ["/api"],
      reservedPaths: [],
      redirectQueryKeys: [],
    })
    const settings = defaultSettings(definition)
    const snapshot = presentationSnapshot(
      registerTheme({ definition }),
      settings,
      { name: "Isolated test store" },
      7
    )
    assert.equal(snapshot.kind, "defined")
    assert.throws(
      () =>
        presentationSnapshot(
          registerTheme({ definition }),
          { ...settings, schemaVersion: 99 },
          snapshot.store,
          7
        ),
      /UNKNOWN_FIELD: settings.schemaVersion/
    )
    assert.throws(
      () =>
        presentationSnapshot(
          registerTheme({ definition }),
          undefined,
          snapshot.store,
          7
        ),
      /EXPECTED_OBJECT: settings/
    )
    for (const [locale, slug] of [
      ["en", "book%2F"],
      ["ar", "كتاب"],
    ]) {
      const match = resolveSiteRoute(
        site,
        locale,
        decodePathname(
          pageHref(site, { pageId: "story", locale, params: { slug } })
        )
      )
      assert.equal(match.kind, "page")
      const context = {
        store: snapshot.store,
        settings: snapshot.settings,
        locale,
        direction: locale === "ar" ? "rtl" : "ltr",
        messages: definition.messages[locale].strings,
        params: match.params,
        images: themeImages(implementation, settings, locale),
      }
      const html = renderToStaticMarkup(
        h(ThemeView, {
          theme: implementation,
          pageId: match.pageId,
          context,
          pageSlots: {},
          layoutSlots: {},
        })
      )
      assert.match(html, /data-layout="editorial"/)
      assert.equal((html.match(/<main /g) ?? []).length, 1)
      assert.ok(!html.includes("<header"))
      assert.ok(html.includes(`<h1>${context.messages.title}</h1>`))
      assert.ok(html.includes(slug))
      const pending = renderToStaticMarkup(
        h(ThemeView, {
          theme: implementation,
          pageId: match.pageId,
          context,
          pageSlots: {},
          layoutSlots: {},
          pending: true,
        })
      )
      assert.match(pending, /data-store-theme="authored"/)
      assert.match(pending, /<main[^>]*id="store-content"/)
      assert.match(pending, /data-store-state="loading"/)
      assert.doesNotMatch(pending, /<h1\b/)
      assert.equal(
        metadataText(
          definition.pages.story.metadata.title,
          context.messages,
          publicBindings(definition.pages.story.bindings, snapshot.store)
        ),
        context.messages.title
      )
    }
    const hiddenMedia = { ...settings, hero: { kind: "media", id: "pending" } }
    assert.equal(themeImages(implementation, hiddenMedia, "en").hero, null)
    assert.equal(
      themeImages(implementation, hiddenMedia, "en", {
        pending: { src: "/ready-media", width: 800, height: 400 },
      }).hero.src,
      "/ready-media"
    )
  } finally {
    assert.ok(
      path
        .resolve(workspace)
        .startsWith(path.join(tmpdir(), "storeapp-page-host-"))
    )
    await rm(workspace, { recursive: true, force: true })
  }
})
