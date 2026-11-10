import assert from "node:assert/strict"
import test from "node:test"
import {
  fetchDisplayRate,
  formatEstimate,
} from "../apps/storefront/server/display-fx-rate.ts"

const now = Date.parse("2026-11-09T12:00:00Z")
const observation = {
  base: "SAR",
  quote: "EGP",
  date: "2026-11-09",
  rate: 13.275,
}

test("Frankfurter supplies an estimate without changing original money", async () => {
  const rate = await fetchDisplayRate("SAR", "EGP", now, async (url) => {
    assert.equal(url, "https://api.frankfurter.dev/v2/rate/SAR/EGP")
    return Response.json(observation)
  })
  const base = { currency: "SAR", minor: "100", scale: 2 }
  assert.equal(formatEstimate(base, "EGP", rate, "en"), "EGP\u00a013.28")
  assert.deepEqual(base, { currency: "SAR", minor: "100", scale: 2 })
})

test("failed, stale, future and mismatched rates yield no estimate", async () => {
  for (const data of [
    { ...observation, date: "2026-11-01" },
    { ...observation, date: "2026-11-10" },
    { ...observation, quote: "USD" },
    { ...observation, rate: 0 },
  ])
    assert.equal(
      await fetchDisplayRate("SAR", "EGP", now, async () =>
        Response.json(data)
      ),
      null
    )
  assert.equal(
    await fetchDisplayRate(
      "SAR",
      "EGP",
      now,
      async () => new Response(null, { status: 503 })
    ),
    null
  )
  assert.equal(
    await fetchDisplayRate("SAR", "EGP", now, async () => {
      throw new Error("offline")
    }),
    null
  )
  assert.equal(
    formatEstimate(
      { currency: "SAR", minor: "100", scale: 2 },
      "EGP",
      null,
      "en"
    ),
    null
  )
})
