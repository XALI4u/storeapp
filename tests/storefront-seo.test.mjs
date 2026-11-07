import assert from "node:assert/strict"
import test from "node:test"
import { readSeoConfig } from "../apps/storefront/features/seo/config.ts"
import { createSeoUrls } from "../apps/storefront/features/seo/urls.ts"
import { compileSite } from "../packages/theme-contract/src/routing/index.ts"

test("resource SEO accepts only real translated parameters rather than copying the current slug", () => {
  const site = compileSite(
    {
      routes: {
        home: { path: "/", indexing: "index" },
        category: {
          path: "/browse/:slug",
          indexing: "index",
          resource: { source: "category", param: "slug" },
        },
      },
      redirects: [],
    },
    {
      locales: ["ar", "en"],
      requiredPages: ["home"],
      privatePages: [],
      rootPageId: "home",
      reservedPrefixes: [],
      reservedPaths: [],
      redirectQueryKeys: [],
    }
  )
  const urls = createSeoUrls(
    site,
    "https://store.example.test",
    (locale, path) => `/${locale}${path}`
  )
  const resolved = urls.alternates(
    "category",
    "en",
    { slug: "books" },
    { en: { slug: "books" }, ar: { slug: "كتب" } }
  )
  assert.equal(resolved.canonical, "https://store.example.test/en/browse/books")
  assert.equal(
    decodeURI(resolved.languages.ar),
    "https://store.example.test/ar/browse/كتب"
  )
  assert.deepEqual(
    Object.keys(
      urls.alternates(
        "category",
        "en",
        { slug: "books" },
        { en: { slug: "books" } }
      ).languages
    ),
    ["en"]
  )
})

test("canonical, language alternates and sitemap agree on published paths", () => {
  const site = compileSite(
    {
      routes: {
        home: { path: "/", indexing: "index" },
        about: {
          path: "/company/about",
          localizedPaths: { ar: "/الشركة/عنا" },
          indexing: "index",
        },
        account: { path: "/account", indexing: "noindex" },
        story: { path: "/stories/:slug", indexing: "index" },
      },
      redirects: [],
    },
    {
      locales: ["ar", "en"],
      rootPageId: "home",
      requiredPages: ["home"],
      privatePages: ["account"],
      reservedPaths: [],
      reservedPrefixes: [],
      redirectQueryKeys: [],
    }
  )
  const urls = createSeoUrls(
    site,
    "https://store.example",
    (locale, href) => `/${locale}${href === "/" ? "" : href}`
  )
  const about = urls.alternates("about", "ar", {})
  assert.equal(
    decodeURI(about.canonical),
    "https://store.example/ar/الشركة/عنا"
  )
  assert.equal(about.languages.en, "https://store.example/en/company/about")
  assert.deepEqual(
    urls.sitemap().find((entry) => entry.url === about.canonical).alternates
      .languages,
    about.languages
  )
  assert.equal(urls.sitemap().length, 4)
  assert.equal(
    urls.alternates("story", "en", { slug: "book" }).languages,
    undefined
  )
})

test("SEO uses an explicit trusted origin and deployment indexing policy", () => {
  assert.deepEqual(
    readSeoConfig({
      STOREFRONT_URL: "https://store.example",
      STOREFRONT_INDEXING: "enabled",
    }),
    { origin: "https://store.example", index: true }
  )
  assert.equal(
    readSeoConfig({
      STOREFRONT_URL: "http://localhost:3000",
      STOREFRONT_INDEXING: "disabled",
    }).index,
    false
  )
  for (const url of [
    "",
    "https://user:secret@store.example",
    "https://store.example/path",
    "https://store.example?token=a",
    "javascript:alert(1)",
  ])
    assert.throws(
      () =>
        readSeoConfig({ STOREFRONT_URL: url, STOREFRONT_INDEXING: "enabled" }),
      /INVALID_SEO_ORIGIN/
    )
  for (const policy of [undefined, "", "true", "Enabled"])
    assert.throws(
      () =>
        readSeoConfig({
          STOREFRONT_URL: "https://store.example",
          STOREFRONT_INDEXING: policy,
        }),
      /INVALID_STOREFRONT_INDEXING/
    )
})
