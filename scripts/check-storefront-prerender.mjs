import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

// Build-artifact verification for the pinned Next 16.4.3 format; not runtime code.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const output = path.join(root, "apps/storefront/.next")
const manifest = JSON.parse(
  await readFile(path.join(output, "prerender-manifest.json"), "utf8")
)
const pages = Object.entries(manifest.routes).filter(
  ([route, entry]) => entry.srcRoute === "/[locale]" && !route.includes("[")
)
assert.ok(pages.length, "No localized home pages were prerendered")
for (const [route] of pages) {
  const html = await readFile(
    path.join(output, "server/app", `${route.slice(1)}.html`),
    "utf8"
  )
  const waiting = html.includes('data-store-state="not-ready"')
  if (!waiting)
    assert.match(
      html,
      /data-store-theme="[a-z][a-z0-9-]*"/,
      `${route}: theme must be in the static shell`
    )
  assert.equal(
    (html.match(/<main\b/g) ?? []).length,
    1,
    `${route}: core must own one main landmark`
  )
  assert.match(
    html,
    /<main[^>]*id="store-content"/,
    `${route}: public content must be in prerendered HTML`
  )
  assert.equal(
    (html.match(/<h1\b/g) ?? []).length,
    1,
    `${route}: theme must provide one static page heading`
  )
  assert.match(html, /href="#store-content"/, `${route}: missing skip link`)
  if (!waiting) {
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
console.log(
  `Verified prerendered public shell, page heading and core request slots for ${pages.length} localized pages.`
)
