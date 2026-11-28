import assert from "node:assert/strict"
import test from "node:test"
import { createOtoQuoteReader } from "../src/oto.ts"

const input = {
  origin: { city: "Riyadh", country: "SA" },
  destination: { city: "Jeddah", country: "SA" },
  currency: "SAR",
  parcel: {
    actualWeightGrams: 1500,
    volumetricWeightGrams: 2100,
    lengthMm: 300,
    widthMm: 250,
    heightMm: 200,
    count: 1,
  },
}
const rate = {
  deliveryOptionId: 7109,
  deliveryCompanyName: "carrier",
  currency: "SAR",
  price: 16.25,
}

const config = {
  environment: "sandbox",
  accountCountry: "SA",
  accountCurrency: "SAR",
  refreshToken: "private-fixture",
  timeoutMs: 3000,
}
const token = {
  success: true,
  access_token: "fixture",
  expires_in: "3600",
}

function reader(fetchRates, fetchToken = async () => Response.json(token)) {
  return createOtoQuoteReader({
    ...config,
    fetcher: (url, options) =>
      url.endsWith("/refreshToken")
        ? fetchToken(url, options)
        : fetchRates(url, options),
  })
}

test("OTO receives cities, dimensions and the greater weight", async () => {
  const adapter = reader(
    async (url, options) => {
      assert.equal(
        url,
        "https://staging-api.tryoto.com/rest/v2/checkOTODeliveryFee"
      )
      assert.equal(options.headers.authorization, "Bearer fixture")
      assert.equal(options.redirect, "error")
      assert.deepEqual(JSON.parse(options.body), {
        originCity: "Riyadh",
        destinationCity: "Jeddah",
        currency: "SAR",
        weight: 2.1,
        length: 30,
        width: 25,
        height: 20,
        packageCount: 1,
        deliveryType: "toCustomerDoorstep",
      })
      const { currency, ...unlabelledRate } = rate
      return Response.json({
        success: true,
        deliveryCompany: [{ ...unlabelledRate, deliveryOptionName: "Express" }],
      })
    },
    async (url, options) => {
      assert.equal(url, "https://staging-api.tryoto.com/rest/v2/refreshToken")
      assert.equal(options.headers.authorization, undefined)
      assert.equal(options.redirect, "error")
      assert.deepEqual(JSON.parse(options.body), {
        refresh_token: "private-fixture",
      })
      return Response.json(token)
    }
  )
  assert.deepEqual(await adapter.rates(input), [
    {
      provider: "oto",
      optionId: "7109",
      carrier: "carrier",
      serviceName: "Express",
      cost: { currency: "SAR", minor: "1625", scale: 2 },
    },
  ])
})

test("OTO rejects failures and malformed prices without substituting a free rate", async () => {
  const quote = (fetcher) => reader(fetcher).rates(input)
  await assert.rejects(
    quote(async () => new Response(null, { status: 502 })),
    /OTO_QUOTE_FAILED/
  )
  await assert.rejects(
    quote(async () => Response.json({ success: false })),
    /INVALID_OTO_RESPONSE/
  )
  await assert.rejects(
    quote(async () =>
      Response.json({
        success: true,
        deliveryCompany: [{ ...rate, currency: "USD" }],
      })
    ),
    /INVALID_OTO_RATE/
  )
  await assert.rejects(
    quote(async () =>
      Response.json({
        success: true,
        deliveryCompany: [{ ...rate, price: 1.234 }],
      })
    ),
    /INVALID_MONEY/
  )
})

test("concurrent quotes share a refresh and a rejected token is replaced on the next request", async () => {
  let refreshes = 0
  const adapter = reader(
    async (_, options) => {
      if (options.headers.authorization === "Bearer fixture")
        return new Response(null, { status: 401 })
      assert.equal(options.headers.authorization, "Bearer replacement")
      return Response.json({ success: true, deliveryCompany: [] })
    },
    async () => {
      refreshes += 1
      return Response.json({
        ...token,
        access_token: refreshes === 1 ? "fixture" : "replacement",
      })
    }
  )
  const failed = await Promise.allSettled([
    adapter.rates(input),
    adapter.rates(input),
  ])
  assert.deepEqual(
    failed.map(({ status }) => status),
    ["rejected", "rejected"]
  )
  assert.equal(refreshes, 1)
  assert.deepEqual(await adapter.rates(input), [])
  assert.equal(refreshes, 2)
})

test("OTO rejects unsupported routes and aborted calls before requesting credentials", async () => {
  const unexpected = async () => assert.fail("unexpected outbound request")
  const adapter = reader(unexpected, unexpected)
  await assert.rejects(
    adapter.rates({ ...input, destination: { city: "Cairo", country: "EG" } }),
    /OTO_ROUTE_UNSUPPORTED/
  )
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(adapter.rates(input, controller.signal), {
    name: "AbortError",
  })
})
