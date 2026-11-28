import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { getDatabase } from "@workspace/database/server"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { initializeMarkets } from "../src/markets/initialize.ts"
import { createMarketService, validateMarket } from "../src/markets/server.ts"
import { listPublicMarkets } from "../src/markets/public.ts"
const input = {
  country: "US",
  currency: "USD",
  displayCurrencies: ["USD"],
  taxPolicy: "exclusive",
  enabled: true,
  labels: { ar: "سوق", en: "Market" },
}
const live = {
  skip: !process.env.MONGODB_TEST_URI && "MONGODB_TEST_URI required",
}
async function fixture(run) {
  const uri = process.env.MONGODB_TEST_URI
  assert.ok(
    uri && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(uri).hostname)
  )
  const config = {
    uri,
    name: `markets_test_${randomUUID().replaceAll("-", "")}`,
  }
  const { db, client } = getDatabase(config)
  await client.connect()
  try {
    await db
      .collection("storeInstallation")
      .insertOne({ key: "store", status: "complete", defaultLocale: "ar" })
    await initializeMarkets(db)
    let allowed = Object.values(C)
    const service = createMarketService({
      database: config,
      locales: ["ar", "en"],
      authorize: async (required) => {
        if (required.some((cap) => !allowed.includes(cap)))
          throw Object.assign(new Error(), { code: "forbidden" })
        return "actor"
      },
    })
    await run({
      db,
      service,
      restrict: (caps) => {
        allowed = caps
      },
    })
  } finally {
    await db.dropDatabase()
    await client.close()
  }
}
test("market requires explicit country, currency and tax policy", () => {
  for (const changes of [
    { country: "ZZ" },
    { taxPolicy: "" },
    { currency: "ZZZ" },
    { displayCurrencies: [] },
    { labels: { fr: "Name" } },
    { country: "USD" },
  ])
    assert.throws(
      () => validateMarket({ ...input, ...changes }, ["ar", "en"], "ar"),
      { code: "invalid" }
    )
})
test(
  "market uniqueness, revisions and current capabilities are enforced",
  live,
  () =>
    fixture(async ({ db, service, restrict }) => {
      const results = await Promise.allSettled([
        service.save(null, null, input),
        service.save(null, null, input),
      ])
      assert.equal(
        results.filter((result) => result.status === "fulfilled").length,
        1
      )
      const row = results.find((result) => result.status === "fulfilled").value
      assert.equal(
        results.find((result) => result.status === "rejected").reason.code,
        "duplicateCountry"
      )
      await assert.rejects(service.save(row.id, row.revision + 1, input), {
        code: "conflict",
      })
      restrict([C.marketsRead])
      await assert.rejects(service.save(row.id, row.revision, input), {
        code: "forbidden",
      })
      assert.equal(
        (await listPublicMarkets(db, "en", ["ar", "en"])).items[0].name,
        "Market"
      )
      restrict(Object.values(C))
      await service.save(row.id, row.revision, { ...input, enabled: false })
      assert.equal(
        (await listPublicMarkets(db, "en", ["ar", "en"])).items.length,
        0
      )
      await initializeMarkets(db)
      assert.equal(await db.collection("accessGrants").countDocuments(), 0)
    })
)
