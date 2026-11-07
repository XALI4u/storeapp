import assert from "node:assert/strict"
import test from "node:test"

// Opt-in: targets an already running storefront, never starts a dev server.
const origin = process.env.STOREFRONT_TEST_ORIGIN
test(
  "localized core pages, missing pages, and technical endpoints use the unified host",
  { skip: !origin },
  async () => {
    for (const [path, expectedTitle] of [
      ["/en", null],
      ["/ar", null],
      ["/en/login", "Sign in"],
      ["/ar/register", "إنشاء حساب"],
    ]) {
      const response = await fetch(new URL(path, origin), {
        redirect: "manual",
      })
      const html = await response.text()
      assert.equal(response.status, 200, path)
      if (expectedTitle) {
        assert.ok(html.includes(`<title>${expectedTitle}</title>`))
        assert.match(html, /name="robots" content="[^"]*noindex/)
      } else assert.match(html, /data-store-(?:theme|state)=/)
    }
    for (const path of [
      "/en/unpublished-routing-test",
      "/ar/unpublished.routing.test",
    ]) {
      const response = await fetch(new URL(path, origin))
      const html = await response.text()
      // Next 16.4 streaming can commit 200 before notFound; noindex is mandatory.
      assert.ok([200, 404].includes(response.status))
      assert.match(html, /name="robots" content="[^"]*noindex/)
      assert.ok(!html.includes('data-store-theme="'))
    }
    for (const [path, type] of [
      ["/api/auth/get-session", "application/json"],
      ["/favicon.ico", "image/"],
      ["/sitemap.xml", "application/xml"],
    ]) {
      const response = await fetch(new URL(path, origin), {
        redirect: "manual",
      })
      assert.equal(response.status, 200, path)
      assert.ok(response.headers.get("content-type").startsWith(type))
      assert.equal(response.headers.get("location"), null)
    }
    const account = await fetch(new URL("/en/account", origin), {
      redirect: "manual",
    })
    const html = await account.text()
    assert.match(html, /(?:NEXT_REDIRECT|http-equiv="refresh")/)
    assert.match(html, /\/en\/login/)
  }
)
