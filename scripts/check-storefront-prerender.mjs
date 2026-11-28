import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { createRequire } from "node:module"

// Build-artifact verification for the pinned Next 16.4.6 format; not runtime code.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const defaultOutput = path.join(root, "apps/storefront/.next")
const require = createRequire(
  new URL("../apps/storefront/package.json", import.meta.url)
)
const { getRouteCacheKey } = require("next/dist/server/lib/route-cache-key.js")
const { RouteKind } = require("next/dist/server/route-kind.js")
const {
  AppPathnameNormalizer,
} = require("next/dist/server/normalizers/built/app/app-pathname-normalizer.js")
const normalizer = new AppPathnameNormalizer()

export async function readPrerenderedHtml(
  output,
  route,
  sourceRoute,
  appPaths
) {
  const owners = Object.keys(appPaths).filter(
    (entry) =>
      entry.endsWith("/page") && normalizer.normalize(entry) === sourceRoute
  )
  assert.equal(
    owners.length,
    1,
    `${route}: expected one owning App Router page`
  )
  // Adapters use scoped artifacts. Use Next's own key calculation instead of
  // duplicating its normalization/hash rules or searching unrelated route files.
  const scopedKey = getRouteCacheKey(route, {
    kind: RouteKind.APP_PAGE,
    sourceRoute: owners[0],
  })
  const candidates = [
    path.join(output, "server/app", `${route.slice(1)}.html`),
    path.join(output, "server", `${scopedKey.replace(/^\/+/, "")}.html`),
  ]
  for (const candidate of candidates) {
    try {
      return await readFile(candidate, "utf8")
    } catch (error) {
      if (error.code !== "ENOENT") throw error
    }
  }
  throw new Error(
    `${route}: prerendered HTML is missing from both standard and adapter-scoped build outputs. Checked: ${candidates.join(", ")}`
  )
}

export async function verifyStorefrontPrerender(output = defaultOutput) {
  const appPaths = JSON.parse(
    await readFile(path.join(output, "server/app-paths-manifest.json"), "utf8")
  )
  const manifest = JSON.parse(
    await readFile(path.join(output, "prerender-manifest.json"), "utf8")
  )
  const pages = Object.entries(manifest.routes).filter(
    ([route, entry]) =>
      ["/[locale]", "/[locale]/[[...path]]"].includes(entry.srcRoute) &&
      /^\/[^/]+$/.test(route) &&
      !route.includes("[")
  )
  assert.ok(pages.length, "No localized home pages were prerendered")
  for (const [route, entry] of pages) {
    const html = await readPrerenderedHtml(
      output,
      route,
      entry.srcRoute,
      appPaths
    )
    // React appends completed Suspense content in hidden segments, then replaces the
    // fallback identified by the matching B:id marker. They are separate views.
    const [shell, ...segments] = html.split(/(?=<div hidden id="S:[\w-]+">)/)
    verifyShell(shell, route)
    const completedShells = segments.filter((segment) =>
      /<main\b/.test(segment)
    )
    assert.ok(
      completedShells.length <= 1,
      `${route}: multiple streamed page shells`
    )
    for (const segment of completedShells) {
      const [, id] = /^<div hidden id="S:([\w-]+)">/.exec(segment) ?? []
      assert.ok(
        id &&
          boundaryContainsMain(shell, id) &&
          html.includes(`$RC("B:${id}","S:${id}")`),
        `${route}: streamed page shell must replace the loading boundary`
      )
      verifyShell(segment, route)
    }
  }
  return pages.length
}

function boundaryContainsMain(shell, id) {
  const marker = `<template id="B:${id}"></template>`
  const start = shell.indexOf(marker)
  if (start === -1) return false

  const fallback = shell.slice(start + marker.length)
  let depth = 1
  for (const comment of fallback.matchAll(/<!--(\$[?!]?|\/\$)-->/g)) {
    depth += comment[1] === "/$" ? -1 : 1
    if (depth === 0) return /<main\b/.test(fallback.slice(0, comment.index))
  }
  return false
}

function verifyShell(html, route) {
  const waiting = html.includes('data-store-state="not-ready"')
  // Query-dependent pages keep the theme/landmarks static and stream their body.
  const loading = html.includes('data-store-state="loading"')
  if (!waiting)
    assert.match(
      html,
      /data-store-theme="[a-z][a-z0-9-]*"/,
      `${route}: theme must be in the static shell`
    )
  assert.equal(
    (html.match(/<main\b/g) ?? []).length,
    1,
    `${route}: expected one main landmark in the page shell`
  )
  assert.match(
    html,
    /<main[^>]*id="store-content"/,
    `${route}: public content must be in prerendered HTML`
  )
  assert.equal(
    (html.match(/<h1\b/g) ?? []).length,
    loading ? 0 : 1,
    `${route}: expected a page heading or themed loading state`
  )
  assert.match(html, /href="#store-content"/, `${route}: missing skip link`)
  if (!waiting && !html.includes('data-theme-layout="defined"')) {
    assert.match(
      html,
      /data-store-slot="header-actions"/,
      `${route}: missing core request region`
    )
    assert.match(
      html,
      /data-store-slot="customer"/,
      `${route}: missing core customer region`
    )
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const count = await verifyStorefrontPrerender()
  console.log(
    `Verified prerendered public shell, page heading and core request slots for ${count} localized pages.`
  )
}
