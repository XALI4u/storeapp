import assert from "node:assert/strict"
import test from "node:test"
import { mkdtemp, readFile, writeFile, symlink, rm } from "node:fs/promises"
import { createRequire, registerHooks } from "node:module"
import { tmpdir } from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import {
  marketProxyHeaders,
  marketCountryHeader,
} from "../apps/storefront/features/markets/protocol.ts"
import { compileSite } from "../packages/theme-contract/src/routing/index.ts"

const require = createRequire(
  new URL("../apps/storefront/package.json", import.meta.url)
)
const ts = require("typescript")
// Next's bundler resolves these extensionless imports; native Node ESM doesn't.
registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(
      ["next/server", "next/navigation", "next/link", "next/headers"].includes(
        specifier
      )
        ? `${specifier}.js`
        : specifier,
      context
    )
  },
})
const { NextRequest } = require("next/server")
const {
  unstable_doesMiddlewareMatch,
} = require("next/experimental/testing/server")
const createMiddleware = require("next-intl/middleware").default

test("market country flows through locale middleware only from the configured platform", () => {
  const middleware = createMiddleware({
    locales: ["ar", "en"],
    defaultLocale: "ar",
    localePrefix: "always",
  })
  for (const [onVercel, supplied, expected] of [
    [false, "US", null],
    [true, "US", "US"],
    [true, "US,CA", null],
    [true, null, null],
  ]) {
    const headers = new Headers({ [marketCountryHeader]: "CA" })
    if (supplied) headers.set("x-vercel-ip-country", supplied)
    const request = new NextRequest("https://test.example/ar", {
      headers: marketProxyHeaders(headers, onVercel),
    })
    const response = middleware(request)
    assert.equal(
      response.headers.get(`x-middleware-request-${marketCountryHeader}`),
      expected
    )
    assert.equal(
      response.headers.get("x-middleware-request-x-next-intl-locale"),
      "ar"
    )
  }
})

test("the real next-intl/Next HTTP adapter redirects before streaming and preserves language headers", async () => {
  const temporary = await mkdtemp(path.join(tmpdir(), "storeapp-proxy-test-"))
  try {
    await symlink(
      path.resolve("apps/storefront/node_modules"),
      path.join(temporary, "node_modules"),
      "junction"
    )
    const source = (
      await readFile("apps/storefront/features/pages/proxy-routing.ts", "utf8")
    ).replace(
      '"next/server"',
      JSON.stringify(pathToFileURL(require.resolve("next/server")).href)
    )
    await writeFile(
      path.join(temporary, "proxy.mjs"),
      ts.transpileModule(source, {
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ESNext,
        },
      }).outputText
    )
    const { createSiteProxy } = await import(
      pathToFileURL(path.join(temporary, "proxy.mjs")).href
    )
    const routing = {
      locales: ["en", "ar"],
      defaultLocale: "en",
      localePrefix: "always",
      localeCookie: { name: "test-locale" },
    }
    const site = compileSite(
      {
        routes: {
          home: { path: "/", indexing: "index" },
          story: {
            path: "/company/:slug",
            localizedPaths: { ar: "/الشركة/:slug" },
            indexing: "index",
          },
        },
        redirects: [
          {
            from: { path: "/old/:slug" },
            to: { pageId: "story", params: { slug: { from: "slug" } } },
            kind: "permanent",
            queryKeys: ["tag"],
          },
          {
            from: { path: "/temporary" },
            to: { pageId: "home", params: {} },
            kind: "temporary",
            queryKeys: [],
          },
        ],
      },
      {
        locales: routing.locales,
        requiredPages: ["home"],
        privatePages: [],
        rootPageId: "home",
        reservedPrefixes: ["/api"],
        reservedPaths: ["/logo.svg"],
        redirectQueryKeys: ["tag"],
      }
    )
    const proxy = createSiteProxy(
      site,
      ["/logo.svg"],
      createMiddleware(routing),
      routing.localeCookie.name
    )
    const redirected = proxy(
      new NextRequest(
        "https://test.example/ar/old/book%252F?tag=a&token=secret&tag=b"
      )
    )
    assert.equal(redirected.status, 308)
    const target = new URL(
      redirected.headers.get("location"),
      "https://test.example"
    )
    assert.equal(decodeURIComponent(target.pathname), "/ar/الشركة/book%2F")
    assert.deepEqual(target.searchParams.getAll("tag"), ["a", "b"])
    assert.equal(target.searchParams.has("token"), false)
    assert.equal(redirected.headers.has("x-middleware-rewrite"), false)
    assert.match(redirected.headers.get("set-cookie"), /test-locale=ar/)
    assert.equal(
      proxy(new NextRequest("https://test.example/en/temporary")).status,
      307
    )
    const asset = proxy(new NextRequest("https://test.example/logo.svg"))
    assert.equal(asset.headers.get("x-middleware-next"), "1")
    assert.equal(asset.headers.has("location"), false)
    const dotted = proxy(
      new NextRequest("https://test.example/en/company/v1.0")
    )
    assert.equal(dotted.status, 200)
    assert.equal(dotted.headers.has("location"), false)
    assert.ok(
      dotted.headers.has("x-middleware-rewrite") ||
        dotted.headers.get("x-middleware-next") === "1"
    )
    const encoded = proxy(
      new NextRequest("https://test.example/en/company/book%252F")
    )
    assert.equal(encoded.headers.has("x-middleware-rewrite"), false)
    assert.equal(encoded.headers.get("x-middleware-next"), "1")
    assert.match(encoded.headers.get("set-cookie"), /test-locale=en/)
    const unprefixed = proxy(
      new NextRequest("https://test.example/company/book%252F?tag=a&tag=b")
    )
    const localized = new URL(unprefixed.headers.get("location"))
    assert.equal(localized.pathname, "/en/company/book%252F")
    assert.deepEqual(localized.searchParams.getAll("tag"), ["a", "b"])
  } finally {
    assert.ok(
      path
        .resolve(temporary)
        .startsWith(path.join(tmpdir(), "storeapp-proxy-test-"))
    )
    await rm(temporary, { recursive: true, force: true })
  }
})

test("the configured Proxy matcher excludes technical endpoints but includes dotted authored pages", async () => {
  const source = await readFile("apps/storefront/proxy.ts", "utf8")
  const config = {
    matcher: JSON.parse(source.match(/matcher:\s*("(?:[^"\\]|\\.)*")/)[1]),
  }
  for (const url of [
    "/api/auth/get-session",
    "/api/themes/revalidate",
    "/_next/static/file.js",
    "/favicon.ico",
    "/sitemap.xml",
    "/robots.txt",
    "/api/categories/revalidate",
    "/sitemaps/categories/sitemap/0.xml",
  ])
    assert.equal(unstable_doesMiddlewareMatch({ config, url }), false, url)
  for (const url of ["/en/company/v1.0", "/ar/login", "/apiculture"])
    assert.equal(unstable_doesMiddlewareMatch({ config, url }), true, url)
})
