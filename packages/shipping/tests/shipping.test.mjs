import assert from "node:assert/strict"
import test from "node:test"
import { moneyFromMinor } from "@workspace/money"
import { selectShippingRate } from "../src/contracts.ts"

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
