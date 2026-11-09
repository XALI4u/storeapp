import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { getDatabase } from "@workspace/database/server"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { initializeItems } from "@workspace/catalog/items/initialize"
import { createItemService } from "@workspace/catalog/items/server"
import { initializeCommerce } from "@workspace/catalog/variants/initialize"
import { createCommerceService } from "@workspace/catalog/variants/server"
import { initializeMarkets } from "@workspace/markets/initialize"
import { createMarketService } from "@workspace/markets/server"
import { initializePricing } from "../src/initialize.ts"
import { createPricingService } from "../src/server.ts"
import { quoteOffers } from "../src/public.ts"
const live = {
  skip: !process.env.MONGODB_TEST_URI && "MONGODB_TEST_URI required",
}
const marketInput = {
  country: "US",
  currency: "USD",
  displayCurrencies: ["USD", "JPY"],
  taxPolicy: "inclusive",
  enabled: true,
  labels: { ar: "سوق", en: "Market" },
}
async function fixture(run) {
  const uri = process.env.MONGODB_TEST_URI
  assert.ok(
    uri && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(uri).hostname)
  )
  const config = {
    uri,
    name: `pricing_test_${randomUUID().replaceAll("-", "")}`,
  }
  const { db, client } = getDatabase(config)
  await client.connect()
  try {
    await db
      .collection("storeInstallation")
      .insertOne({ key: "store", status: "complete", defaultLocale: "ar" })
    await initializeItems(db, ["ar", "en"])
    await initializeCommerce(db)
    await initializeMarkets(db)
    await initializePricing(db)
    let allowed = Object.values(C)
    const authorize = async (required) => {
      if (required.some((cap) => !allowed.includes(cap)))
        throw Object.assign(new Error(), { code: "forbidden" })
      return "actor"
    }
    const items = createItemService({
        database: config,
        locales: ["ar", "en"],
        authorize,
      }),
      commerce = createCommerceService({
        database: config,
        locales: ["ar", "en"],
        authorize,
      }),
      markets = createMarketService({
        database: config,
        locales: ["ar", "en"],
        authorize,
      }),
      service = createPricingService({ database: config, authorize })
    const text = {
      name: "Product",
      slug: "product",
      description: "",
      seoTitle: "",
      seoDescription: "",
      imageAlt: "",
    }
    const item = await items.save(null, null, {
      status: "published",
      imageId: null,
      translations: { ar: text, en: text },
    })
    const offer = await commerce.saveOffer(item.id, null, null, {
      variantId: null,
      status: "published",
      mode: "ready",
      labels: { ar: "عرض", en: "Offer" },
    })
    const market = await markets.save(null, null, marketInput)
    const input = {
      offerId: offer.id,
      marketId: market.id,
      currency: "USD",
      decimal: "0",
      enabled: true,
    }
    await run({
      db,
      service,
      markets,
      commerce,
      item,
      offer,
      market,
      input,
      restrict: (caps) => {
        allowed = caps
      },
    })
  } finally {
    await db.dropDatabase()
    await client.close()
  }
}
test(
  "zero is explicit, missing currency is unavailable and money remains exact",
  live,
  () =>
    fixture(async ({ db, service, offer, market, input }) => {
      let row = await service.save(null, null, input)
      const quotes = await quoteOffers(db, [offer.id], market.id, "USD", "en", [
        "ar",
        "en",
      ])
      assert.equal(quotes[0].money.minor, "0")
      assert.equal(quotes[0].taxPolicy, "inclusive")
      assert.deepEqual(
        await quoteOffers(db, [offer.id], market.id, "JPY", "en", ["ar", "en"]),
        []
      )
      row = await service.save(row.id, row.revision, {
        ...input,
        decimal: "9007199254740993123456789.12",
      })
      assert.equal(row.money.minor, "900719925474099312345678912")
      await assert.rejects(
        service.save(null, null, { ...input, currency: "JPY", decimal: "1.2" }),
        { code: "invalid" }
      )
      await assert.rejects(
        service.save(null, null, { ...input, currency: "KWD" }),
        { code: "invalidMarket" }
      )
    })
)
test(
  "price identity is unique, concurrent edits conflict and permission loss is immediate",
  live,
  () =>
    fixture(async ({ service, input, restrict }) => {
      const results = await Promise.allSettled([
        service.save(null, null, input),
        service.save(null, null, input),
      ])
      assert.equal(
        results.filter((result) => result.status === "fulfilled").length,
        1
      )
      assert.equal(
        results.find((result) => result.status === "rejected").reason.code,
        "duplicatePrice"
      )
      const row = results.find((result) => result.status === "fulfilled").value
      const edits = await Promise.allSettled([
        service.save(row.id, row.revision, { ...input, decimal: "1" }),
        service.save(row.id, row.revision, { ...input, decimal: "2" }),
      ])
      assert.equal(
        edits.filter((result) => result.status === "fulfilled").length,
        1
      )
      restrict([C.pricingRead])
      await assert.rejects(service.save(null, null, input), {
        code: "forbidden",
      })
    })
)
test(
  "price references freeze market meaning and market deactivation removes quotes",
  live,
  () =>
    fixture(async ({ db, service, markets, market, offer, input }) => {
      await service.save(null, null, input)
      await assert.rejects(
        markets.save(market.id, market.revision, {
          ...marketInput,
          taxPolicy: "exclusive",
        }),
        { code: "inUse" }
      )
      await markets.save(market.id, market.revision, {
        ...marketInput,
        enabled: false,
      })
      assert.deepEqual(
        await quoteOffers(db, [offer.id], market.id, "USD", "en", ["ar", "en"]),
        []
      )
      await initializePricing(db)
      assert.equal(await db.collection("accessGrants").countDocuments(), 0)
    })
)
test(
  "concurrent price creation and draft offer deletion do not leave orphan prices",
  live,
  () =>
    fixture(async ({ db, service, commerce, item, input }) => {
      const draft = await commerce.saveOffer(item.id, null, null, {
        variantId: null,
        status: "draft",
        mode: "made-to-order",
        labels: { ar: "مسودة" },
      })
      const results = await Promise.allSettled([
        commerce.removeOffer(item.id, draft.id, draft.revision),
        service.save(null, null, { ...input, offerId: draft.id }),
      ])
      assert.equal(
        results.filter((result) => result.status === "fulfilled").length,
        1
      )
      if (await db.collection("offerPrices").findOne({ offerId: draft.id }))
        assert.ok(
          await db.collection("physicalOffers").findOne({ _id: draft.id })
        )
    })
)

test(
  "market reinterpretation and first price creation serialize through the market record",
  live,
  () =>
    fixture(async ({ db, service, markets, market, input }) => {
      const results = await Promise.allSettled([
        service.save(null, null, input),
        markets.save(market.id, market.revision, {
          ...marketInput,
          currency: "GBP",
          displayCurrencies: ["GBP"],
        }),
      ])
      assert.equal(
        results.filter((result) => result.status === "fulfilled").length,
        1
      )
      if (await db.collection("offerPrices").findOne({ marketId: market.id }))
        assert.equal((await markets.get(market.id)).currency, "USD")
    })
)

test("product editor lists only prices for the selected offer", live, () =>
  fixture(async ({ service, commerce, item, input }) => {
    const second = await commerce.saveOffer(item.id, null, null, {
      variantId: null,
      status: "published",
      mode: "made-to-order",
      labels: { ar: "حسب الطلب", en: "Made to order" },
    })
    const firstPrice = await service.save(null, null, input)
    await service.save(null, null, { ...input, offerId: second.id })
    assert.equal((await service.list()).items.length, 2)
    assert.deepEqual(
      (await service.list(null, input.offerId)).items.map((row) => row.id),
      [firstPrice.id]
    )
    await assert.rejects(service.list(null, "invalid"), { code: "invalid" })
  })
)
