import assert from "node:assert/strict"
import test from "node:test"
import {
  compileSite,
  legacySite,
  pageHref,
  resolveSiteRoute,
  decodePathname,
  redirectQuery,
  translatedPageHref,
} from "../packages/theme-contract/src/routing/index.ts"

test("category resource routes keep arbitrary author paths and validate parameter ownership", () => {
  const definition = fixture()
  definition.routes.article.resource = { source: "category", param: "slug" }
  const site = compileSite(definition, policy)
  assert.equal(site.definition.routes.article.resource.param, "slug")
  definition.routes.article.resource.param = "not-present"
  assert.throws(() => compileSite(definition, policy))
  definition.routes.article.resource = { source: "unknown", param: "slug" }
  assert.throws(() => compileSite(definition, policy))
})

test("language changes use translated resource parameters and preserve query/hash without guessing missing translations", () => {
  const site = compileSite(fixture(), policy)
  const current = {
    pageId: "article",
    locale: "en",
    params: { slug: "book" },
    query: [
      ["tag", "one"],
      ["tag", "two"],
    ],
    hash: "chapter 1",
  }
  const href = translatedPageHref(site, current, "ar", { slug: "كتاب" })
  const url = new URL(href, "https://example.invalid")
  assert.equal(
    resolveSiteRoute(site, "ar", decodePathname(url.pathname)).params.slug,
    "كتاب"
  )
  assert.deepEqual(url.searchParams.getAll("tag"), ["one", "two"])
  assert.equal(url.hash, "#chapter%201")
  assert.equal(translatedPageHref(site, current, "ar", null), null)
})

const policy = {
  locales: ["en", "ar"],
  reservedPrefixes: ["/api", "/_next"],
  reservedPaths: ["/favicon.ico"],
  requiredPages: ["home"],
  privatePages: ["account"],
  rootPageId: "home",
  redirectQueryKeys: ["tag"],
}
function fixture() {
  return {
    routes: {
      home: { path: "/", indexing: "index" },
      article: {
        path: "/articles/:slug",
        localizedPaths: { ar: "/مقالات/:slug" },
        indexing: "index",
      },
      latest: { path: "/articles/new", indexing: "index" },
    },
    redirects: [
      {
        from: { path: "/old/:name" },
        to: { pageId: "article", params: { slug: { from: "name" } } },
        kind: "permanent",
        queryKeys: ["tag"],
      },
    ],
  }
}
test("localized routes preserve repeated query values and encode parameters once", () => {
  const site = compileSite(fixture(), policy)
  const href = pageHref(site, {
    pageId: "article",
    locale: "ar",
    params: { slug: "كتاب%2F" },
    query: [
      ["tag", "a"],
      ["tag", "b"],
    ],
    hash: "section",
  })
  const url = new URL(href, "https://example.invalid")
  assert.deepEqual(url.searchParams.getAll("tag"), ["a", "b"])
  assert.deepEqual(resolveSiteRoute(site, "ar", decodePathname(url.pathname)), {
    kind: "page",
    pageId: "article",
    params: { slug: "كتاب%2F" },
  })
  assert.equal(url.hash, "#section")
  assert.equal(
    resolveSiteRoute(site, "en", ["articles", "new"]).pageId,
    "latest"
  )
  assert.throws(
    () =>
      pageHref(site, {
        pageId: "article",
        locale: "en",
        params: { slug: "new" },
      }),
    /SHADOWED/
  )
})
test("redirects map parameters and only retain declared query keys", () => {
  const site = compileSite(fixture(), policy)
  const match = resolveSiteRoute(site, "en", ["old", "example"])
  assert.equal(match.status, 308)
  assert.deepEqual(match.params, { slug: "example" })
  assert.deepEqual(
    redirectQuery(match, new URLSearchParams("tag=a&token=secret&tag=b")),
    [
      ["tag", "a"],
      ["tag", "b"],
    ]
  )
  assert.equal(resolveSiteRoute(site, "en", ["old", "new"]).kind, "not-found")
})
test("invalid, ambiguous and reserved routes fail before publication", () => {
  for (const path of [
    "/api/auth",
    "/_next/test",
    "/favicon.ico",
    "/en/page",
    "/a//b",
    "/a/..",
    "/a/%61",
    "/a/:id/:id",
  ]) {
    const definition = fixture()
    definition.routes.bad = { path, indexing: "index" }
    assert.throws(() => compileSite(definition, policy), undefined, path)
  }
  const duplicate = fixture()
  duplicate.routes.other = { path: "/articles/:other", indexing: "index" }
  assert.throws(() => compileSite(duplicate, policy), /AMBIGUOUS/)
  const loop = fixture()
  loop.redirects[0].from.path = "/articles/:name"
  assert.throws(() => compileSite(loop, policy), /COLLISION/)
  for (const path of ["/a%2fb", "/%2e%2e", "/a\\b", "/%ZZ"])
    assert.equal(decodePathname(path), null)
})
test("legacy route adaptation is explicit and preserves privacy", () => {
  const site = legacySite({ home: "/", account: "/account" }, ["account"])
  assert.equal(site.routes.account.indexing, "noindex")
  const compiled = compileSite(site, policy)
  assert.equal(resolveSiteRoute(compiled, "en", []).pageId, "home")
  assert.equal(resolveSiteRoute(compiled, "en", ["missing"]).kind, "not-found")
})
