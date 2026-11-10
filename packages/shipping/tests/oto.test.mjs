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

test("OTO receives cities, dimensions and the greater weight", async () => {
  const reader = createOtoQuoteReader({
    environment: "sandbox",
    getAccessToken: async () => "fixture",
    fetcher: async (url, options) => {
      assert.equal(
        url,
        "https://staging-api.tryoto.com/rest/v2/checkOTODeliveryFee"
      )
      assert.equal(options.headers.authorization, "Bearer fixture")
      assert.equal(options.redirect, "error")
      assert.deepEqual(JSON.parse(options.body), {
        originCity: "Riyadh",
        originCountry: "SA",
        destinationCity: "Jeddah",
        destinationCountry: "SA",
        currency: "SAR",
        weight: 2.1,
        length: 30,
        width: 25,
        height: 20,
        packageCount: 1,
      })
      return Response.json({ success: true, deliveryCompany: [rate] })
    },
  })
  assert.deepEqual(await reader.rates(input), [
    {
      provider: "oto",
      optionId: "7109",
      carrier: "carrier",
      cost: { currency: "SAR", minor: "1625", scale: 2 },
    },
  ])
})

test("OTO rejects failures and malformed prices without substituting a free rate", async () => {
  const quote = (fetcher) =>
    createOtoQuoteReader({
      environment: "sandbox",
      getAccessToken: async () => "fixture",
      fetcher,
    }).rates(input)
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
