import assert from "node:assert/strict"
import test from "node:test"

import { createRequestHandler } from "../src/request.ts"

const invalidLocale = new Error("invalid locale")
const createRequestConfig = (options) =>
  createRequestHandler(options, () => {
    throw invalidLocale
  })

const params = (locale) => ({ locale })

test("consumers keep different locales and catalogs without shared state", async () => {
  const first = createRequestConfig({
    locales: ["fr"],
    getLocale: async () => "fr",
    getConfig: (locale) => ({ messages: { app: `first:${locale}` } }),
  })
  const second = createRequestConfig({
    locales: ["ja"],
    getLocale: () => "ja",
    getConfig: (locale) => ({ messages: { app: `second:${locale}` } }),
  })
  assert.deepEqual(await first(params()), {
    locale: "fr",
    messages: { app: "first:fr" },
  })
  assert.deepEqual(await second(params()), {
    locale: "ja",
    messages: { app: "second:ja" },
  })
})

test("explicit locale overrides the route and preserves request options", async () => {
  const config = createRequestConfig({
    locales: ["fr", "ja"],
    getLocale: () => assert.fail("route must not be read for an override"),
    getConfig: (locale) => ({ messages: { locale }, timeZone: "UTC" }),
  })
  assert.deepEqual(await config(params("ja")), {
    locale: "ja",
    messages: { locale: "ja" },
    timeZone: "UTC",
  })
})

for (const invalid of [undefined, "", "../private", "en"]) {
  test(`invalid route locale ${JSON.stringify(invalid)} is rejected before loading`, async () => {
    const config = createRequestConfig({
      locales: ["fr"],
      getLocale: () => invalid,
      getConfig: () => assert.fail("invalid locale reached the catalog loader"),
    })
    await assert.rejects(config(params()), (error) => error === invalidLocale)
  })
}

test("an invalid explicit locale is rejected without using the route", async () => {
  const config = createRequestConfig({
    locales: ["fr"],
    getLocale: () => assert.fail("invalid override must not fall back"),
    getConfig: () => assert.fail("invalid override reached the catalog loader"),
  })
  await assert.rejects(config(params("en")), (error) => error === invalidLocale)
})

test("catalog failures propagate instead of substituting another language", async () => {
  const failure = new Error("catalog unavailable")
  const config = createRequestConfig({
    locales: ["fr"],
    getLocale: () => "fr",
    getConfig: async () => {
      throw failure
    },
  })
  await assert.rejects(config(params()), (error) => error === failure)
})
