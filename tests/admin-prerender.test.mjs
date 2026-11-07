import assert from "node:assert/strict"
import test from "node:test"
import { readFile } from "node:fs/promises"
import { locales } from "../apps/admin/i18n/config.ts"
import { readPrerenderedHtml } from "../scripts/check-storefront-prerender.mjs"
import { fileURLToPath } from "node:url"

const output = fileURLToPath(new URL("../apps/admin/.next/", import.meta.url))
const appPaths = JSON.parse(
  await readFile(
    new URL(
      "../apps/admin/.next/server/app-paths-manifest.json",
      import.meta.url
    ),
    "utf8"
  )
)

// The shell must wait for request-time authorization.
for (const locale of locales) {
  test(`${locale}: admin shell is absent before the request authorization decision`, async () => {
    for (const page of [
      `/${locale}`,
      `/${locale}/themes`,
      `/${locale}/users`,
      `/${locale}/api-keys`,
    ]) {
      const html = (
        await readPrerenderedHtml(
          output,
          page,
          page.replace(`/${locale}`, "/[locale]"),
          appPaths
        )
      ).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
      assert.match(html, /data-slot="access-loading"/, page)
      assert.match(html, /data-slot="access-spinner"/, page)
      assert.doesNotMatch(
        html,
        /data-slot="sidebar"|<header\b|id="overview-title"|id="themes-title"/,
        page
      )
      assert.doesNotMatch(html, /name="accent"|name="theme"/, page)
    }
  })
}
