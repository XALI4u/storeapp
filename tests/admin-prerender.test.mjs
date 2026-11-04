import assert from "node:assert/strict"
import test from "node:test"
import { readFile } from "node:fs/promises"
import { locales } from "../apps/admin/i18n/config.ts"

// Production-output regression: run after `pnpm --filter admin build` locally.
// Strip scripts so RSC metadata cannot masquerade as immediately visible HTML.
for (const locale of locales) {
  test(`${locale}: admin HTML includes the shell and page content before request data`, async () => {
    const messages = JSON.parse(
      await readFile(
        new URL(`../apps/admin/messages/${locale}.json`, import.meta.url),
        "utf8"
      )
    )
    for (const page of [`${locale}.html`, `${locale}/themes.html`]) {
      const html = (
        await readFile(
          new URL(`../apps/admin/.next/server/app/${page}`, import.meta.url),
          "utf8"
        )
      ).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
      assert.ok(
        html.includes('data-slot="sidebar"'),
        `${page}: missing persistent sidebar`
      )
      assert.match(html, /<header\b/, `${page}: missing header`)
      if (page.endsWith("/themes.html")) {
        assert.match(html, /id="themes-title"/)
        assert.ok(html.includes(messages.Themes.title))
        assert.match(html, /data-slot="card-title"/)
        assert.match(html, /data-slot="card-description"/)
        assert.match(html, /data-slot="skeleton"/)
        assert.doesNotMatch(
          html,
          /name="accent"/,
          "saved settings must wait for authorization"
        )
        assert.doesNotMatch(
          html,
          /name="theme"/,
          "mutation forms must not be prerendered"
        )
      } else {
        assert.match(html, /id="overview-title"/)
        assert.ok(html.includes(messages.Dashboard.title))
      }
    }
  })
}
