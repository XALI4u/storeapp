import assert from "node:assert/strict"
import test from "node:test"
import { moneyFromMinor } from "@workspace/commerce/money"
import { selectShippingRate } from "../src/contracts.ts"
import { createShippingQuoteService } from "../src/server.ts"
import { packIdenticalUnits } from "../src/packing.ts"

test("packed units use the configured volumetric divisor and reject unsupported mixed parcels", () => {
  const parcel = {
    weightGrams: 1500,
    lengthMm: 300,
    widthMm: 250,
    heightMm: 200,
  }
  const measurements = new Map([
    ["a", parcel],
    ["b", { ...parcel, heightMm: 201 }],
  ])
  assert.deepEqual(
    packIdenticalUnits([{ itemId: "a", quantity: 2 }], measurements, 5000),
    {
      actualWeightGrams: 1500,
      volumetricWeightGrams: 3000,
      lengthMm: 300,
      widthMm: 250,
      heightMm: 200,
      count: 2,
    }
  )
  assert.equal(
    packIdenticalUnits(
      [
        { itemId: "a", quantity: 1 },
        { itemId: "b", quantity: 1 },
      ],
      measurements,
      5000
    ),
    null
  )
  assert.equal(
    packIdenticalUnits(
      [{ itemId: "missing", quantity: 1 }],
      measurements,
      5000
    ),
    null
  )
})

test("a shipping rate is bound to the provider, destination context, expiry and currency", () => {
  const scope = {
    marketId: "market",
    currency: "SAR",
    fingerprint: "shipment-a",
  }
  const rate = {
    provider: "oto",
    optionId: "option",
    carrier: "carrier",
    cost: moneyFromMinor("2700", "SAR"),
  }
  const expiresAt = new Date("2026-11-09T10:30:00Z")
  const now = new Date("2026-11-09T10:00:00Z")
  const quote = { scope, expiresAt, rates: [rate] }
  assert.deepEqual(selectShippingRate(quote, scope, rate, now), rate)
  assert.throws(
    () => selectShippingRate(quote, scope, rate, expiresAt),
    /SHIPPING_QUOTE_UNAVAILABLE/
  )
  assert.throws(
    () =>
      selectShippingRate(
        quote,
        { ...scope, fingerprint: "shipment-b" },
        rate,
        now
      ),
    /SHIPPING_QUOTE_UNAVAILABLE/
  )
  assert.throws(
    () => selectShippingRate(quote, scope, { ...rate, provider: "other" }, now),
    /SHIPPING_RATE_UNAVAILABLE/
  )
  assert.throws(
    () =>
      selectShippingRate({ ...quote, rates: [rate, rate] }, scope, rate, now),
    /SHIPPING_RATE_UNAVAILABLE/
  )
  assert.throws(
    () =>
      selectShippingRate(
        { ...quote, rates: [{ ...rate, cost: moneyFromMinor("2700", "USD") }] },
        scope,
        rate,
        now
      ),
    /SHIPPING_RATE_UNAVAILABLE/
  )
})

test("checkout quotes are bound to the owned cart, destination, settings and packed parcel", async () => {
  const shipment = {
    accountId: "buyer",
    cartId: "cart",
    cartRevision: 4,
    marketId: "market",
    marketCountry: "SA",
    addressRevision: "address-a:1",
    shippingSettingsRevision: "settings:1",
    origin: { city: "Riyadh", country: "SA" },
    destination: { city: "Jeddah", country: "SA" },
    currency: "SAR",
    parcel: {
      actualWeightGrams: 500,
      volumetricWeightGrams: 600,
      lengthMm: 200,
      widthMm: 150,
      heightMm: 100,
      count: 1,
    },
  }
  const rate = {
    provider: "carrier",
    optionId: "express",
    carrier: "Carrier",
    cost: moneyFromMinor("2700", "SAR"),
  }
  let now = 0
  let calls = 0
  const service = createShippingQuoteService({
    reader: {
      id: rate.provider,
      async rates(input) {
        calls += 1
        assert.deepEqual(input, {
          origin: shipment.origin,
          destination: shipment.destination,
          currency: shipment.currency,
          parcel: shipment.parcel,
        })
        return [rate]
      },
    },
    validityMs: 1000,
    now: () => now,
  })

  await assert.rejects(
    service.quote({ ...shipment, marketCountry: "EG" }),
    /INVALID_SHIPPING_CONTEXT/
  )
  assert.equal(calls, 0)
  const quote = await service.quote(shipment)
  assert.deepEqual(service.select(quote, shipment, rate), rate)
  for (const change of [
    { accountId: "another-buyer" },
    { cartRevision: 5 },
    { addressRevision: "address-a:2" },
    { shippingSettingsRevision: "settings:2" },
    { parcel: { ...shipment.parcel, count: 2 } },
  ]) {
    assert.throws(
      () => service.select(quote, { ...shipment, ...change }, rate),
      /SHIPPING_QUOTE_UNAVAILABLE/
    )
  }
  now = 1000
  assert.throws(
    () => service.select(quote, shipment, rate),
    /SHIPPING_QUOTE_UNAVAILABLE/
  )
})
