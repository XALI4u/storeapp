import assert from "node:assert/strict"
import test from "node:test"
import { createSeoUrls, pageSeo, seoOrigin } from "../src/index.ts"

test("SEO is independent of the router and preserves exactly-once encoding", () => {
  const urls = createSeoUrls({
    origin: "https://store.example/",
    locales: ["ar", "en"],
    staticPages: ["home"],
    href: (page, locale, params) =>
      `/${locale}/${page === "home" ? "" : `stories/${encodeURIComponent(params.slug)}`}`,
  })
  assert.equal(
    urls.alternates("story", "en", { slug: "book%2F" }).canonical,
    "https://store.example/en/stories/book%252F"
  )
  assert.equal(
    urls.alternates("story", "ar", { slug: "كتاب" }).languages,
    undefined
  )
  assert.deepEqual(
    urls.sitemap().map((entry) => entry.url),
    ["https://store.example/ar/", "https://store.example/en/"]
  )
  assert.deepEqual(urls.sitemap()[0].alternates.languages, {
    ar: "https://store.example/ar/",
    en: "https://store.example/en/",
  })
  assert.throws(
    () => urls.alternates("home", "fr", {}),
    /UNSUPPORTED_SEO_LOCALE/
  )
})

test("canonical paths cannot escape the configured origin or carry tracking queries", () => {
  for (const pathname of [
    "https://other.example/page",
    "//other.example/page",
    "/\\other.example/page",
    "/page?tracking=a",
    "/page#section",
  ]) {
    const urls = createSeoUrls({
      origin: "https://store.example",
      locales: ["en"],
      staticPages: ["home"],
      href: () => pathname,
    })
    assert.throws(() => urls.alternates("home", "en", {}), /INVALID_SEO_PATH/)
    assert.throws(() => urls.sitemap(), /INVALID_SEO_PATH/)
  }
  for (const value of [
    "",
    "javascript:alert(1)",
    "https://user:secret@store.example",
    "https://store.example/path",
    "https://store.example#x",
  ])
    assert.throws(() => seoOrigin(value), /INVALID_SEO_ORIGIN/)
})

test("both page privacy and deployment policy govern metadata indexing", () => {
  const alternates = { canonical: "https://store.example/en/" }
  for (const [pageIndex, enabled] of [
    [false, true],
    [true, false],
    [false, false],
  ]) {
    const metadata = pageSeo(
      { title: "Account", index: pageIndex },
      enabled,
      alternates
    )
    assert.deepEqual(metadata.robots, { index: false, follow: false })
    assert.equal(metadata.alternates, undefined)
  }
  assert.equal(
    pageSeo({ title: "Store", index: true }, true, alternates).alternates,
    alternates
  )
  assert.throws(
    () => pageSeo({ title: " ", index: true }, true),
    /MISSING_SEO_TITLE/
  )
})
