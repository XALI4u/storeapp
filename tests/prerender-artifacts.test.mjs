import assert from "node:assert/strict"
import test from "node:test"
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { createRequire } from "node:module"
import { verifyStorefrontPrerender } from "../scripts/check-storefront-prerender.mjs"

const require = createRequire(
  new URL("../apps/storefront/package.json", import.meta.url)
)
const { getRouteCacheKey } = require("next/dist/server/lib/route-cache-key.js")
const { RouteKind } = require("next/dist/server/route-kind.js")
const sourcePage = "/(shop)/[locale]/page"
const html =
  '<div data-store-theme="fixture"><a href="#store-content">Skip</a><header><div data-store-slot="header-actions"></div><div data-store-slot="customer"></div></header><main id="store-content"><h1>Fixture</h1></main></div>'

async function fixture(operation) {
  const output = await mkdtemp(path.join(tmpdir(), "storeapp-prerender-test-"))
  try {
    await mkdir(path.join(output, "server"))
    await writeFile(
      path.join(output, "prerender-manifest.json"),
      JSON.stringify({
        routes: { "/ar": { srcRoute: "/[locale]", dataRoute: "/ar.rsc" } },
      })
    )
    await writeFile(
      path.join(output, "server/app-paths-manifest.json"),
      JSON.stringify({ [sourcePage]: "app/(shop)/[locale]/page.js" })
    )
    await operation(output)
  } finally {
    await rm(output, { recursive: true, force: true })
  }
}

async function writeHtml(output, scoped, content = html) {
  const relative = scoped
    ? `${getRouteCacheKey("/ar", { kind: RouteKind.APP_PAGE, sourceRoute: sourcePage }).replace(/^\/+/, "")}.html`
    : "app/ar.html"
  const file = path.join(output, "server", relative)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, content)
}

test("prerender check accepts the standard Next HTML output", () =>
  fixture(async (output) => {
    await writeHtml(output, false)
    assert.equal(await verifyStorefrontPrerender(output), 1)
  }))

test("prerender check accepts adapter-scoped HTML without server/app/ar.html", () =>
  fixture(async (output) => {
    await writeHtml(output, true)
    assert.equal(await verifyStorefrontPrerender(output), 1)
  }))

test("missing artifacts still fail with an actionable error", () =>
  fixture(async (output) => {
    await assert.rejects(
      verifyStorefrontPrerender(output),
      /missing from both standard and adapter-scoped/
    )
  }))

test("v3 keeps accessibility without imposing the legacy header or customer slot", () =>
  fixture(async (output) => {
    await writeHtml(
      output,
      false,
      '<div data-store-theme="modern" data-theme-layout="defined"><a href="#store-content">Skip</a><section><main id="store-content"><h1>Authored page</h1></main></section></div>'
    )
    assert.equal(await verifyStorefrontPrerender(output), 1)
  }))

test("adapter output must contain the public content and core request slots", () =>
  fixture(async (output) => {
    await writeHtml(
      output,
      true,
      html.replace('data-store-slot="customer"', 'data-unrelated="customer"')
    )
    await assert.rejects(
      verifyStorefrontPrerender(output),
      /missing core customer region/
    )
  }))

test("query-dependent pages keep the theme and accessible landmark while loading", () =>
  fixture(async (output) => {
    await writeHtml(
      output,
      true,
      '<div data-store-theme="modern" data-theme-layout="defined"><a href="#store-content">Skip</a><main id="store-content"><div data-store-state="loading" aria-busy="true"></div></main></div>'
    )
    assert.equal(await verifyStorefrontPrerender(output), 1)
  }))

const themedLoadingShell =
  '<div data-store-theme="fixture" data-theme-layout="defined" data-store-state="loading"><a href="#store-content">Skip</a><main id="store-content" aria-busy="true"></main></div>'

test("the fallback and the streamed replacement each own one main landmark", () =>
  fixture(async (output) => {
    await writeHtml(
      output,
      false,
      `<!--$?--><template id="B:6"></template>${themedLoadingShell}<!--/$--><div hidden id="S:6">${html}</div><script>$RC("B:6","S:6")</script>`
    )
    assert.equal(await verifyStorefrontPrerender(output), 1)
  }))

test("two main landmarks in the same shell are still rejected", () =>
  fixture(async (output) => {
    await writeHtml(
      output,
      false,
      themedLoadingShell + '<main id="extra"></main>'
    )
    await assert.rejects(
      verifyStorefrontPrerender(output),
      /expected one main landmark/
    )
  }))

test("a hidden page shell needs a matching replacement boundary", () =>
  fixture(async (output) => {
    await writeHtml(
      output,
      false,
      `${themedLoadingShell}<div hidden id="S:6">${html}</div>`
    )
    await assert.rejects(
      verifyStorefrontPrerender(output),
      /must replace the loading boundary/
    )
  }))

test("a streamed inner slot cannot add a second page landmark", () =>
  fixture(async (output) => {
    await writeHtml(
      output,
      false,
      `${html}<!--$?--><template id="B:6"></template><!--/$--><div hidden id="S:6">${html}</div><script>$RC("B:6","S:6")</script>`
    )
    await assert.rejects(
      verifyStorefrontPrerender(output),
      /must replace the loading boundary/
    )
  }))

test("an empty streaming document still fails the public shell check", () =>
  fixture(async (output) => {
    await writeHtml(
      output,
      true,
      "<html><body><!--$?--><template></template></body></html>"
    )
    await assert.rejects(
      verifyStorefrontPrerender(output),
      /theme must be in the static shell/
    )
  }))

test("an adapter artifact from a different route owner is not accepted", () =>
  fixture(async (output) => {
    const wrong = getRouteCacheKey("/ar", {
      kind: RouteKind.APP_PAGE,
      sourceRoute: "/(other)/[locale]/page",
    })
    const file = path.join(
      output,
      "server",
      `${wrong.replace(/^\/+/, "")}.html`
    )
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, html)
    await assert.rejects(
      verifyStorefrontPrerender(output),
      /missing from both standard and adapter-scoped/
    )
  }))
