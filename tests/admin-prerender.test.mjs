import assert from "node:assert/strict"
import test from "node:test"
import { readFile } from "node:fs/promises"
import { locales } from "../apps/admin/i18n/config.ts"

// The user's standalone-denial contract requires the entire shell to wait for access.
for (const locale of locales) {
  test(`${locale}: admin shell is absent before the request authorization decision`, async () => {
    for (const page of [
      `${locale}.html`,
      `${locale}/themes.html`,
      `${locale}/users.html`,
      `${locale}/api-keys.html`,
    ]) {
      const html = (
        await readFile(
          new URL(`../apps/admin/.next/server/app/${page}`, import.meta.url),
          "utf8"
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
