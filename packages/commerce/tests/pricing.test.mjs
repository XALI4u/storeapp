import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { getDatabase } from "@workspace/database/server"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { initializeItems } from "@workspace/commerce/catalog/items/initialize"
import { createItemService } from "@workspace/commerce/catalog/items/server"
import { initializeCommerce } from "@workspace/commerce/catalog/variants/initialize"
import { createCommerceService } from "@workspace/commerce/catalog/variants/server"
import { initializeMarkets } from "@workspace/commerce/markets/initialize"
import { createMarketService } from "@workspace/commerce/markets/server"
import { initializePricing } from "../src/pricing/initialize.ts"
import { createPricingService } from "../src/pricing/server.ts"
import { applyBlueprint, checkBlueprint, listBlueprints, saveBlueprint } from "../src/catalog/variants/library.ts"
import { initializeProductSale } from "../src/catalog/initial-sale.ts"
import { createInventoryOperations } from "../src/inventory/server.ts"
import { writePricingSettings } from "../src/pricing/settings.ts"
import { assignDigitalFile } from "../src/catalog/items/digital-file.ts"
import { quoteOffers } from "../src/pricing/public.ts"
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
      items,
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

test(
  "product creation commits the first offer, exact default price, SKU and ready stock together",
  live,
  () =>
    fixture(async ({ db, service, commerce, items, market, restrict }) => {
      await writePricingSettings(db, 0, { country: "US", currency: "USD" })
      const inventory = createInventoryOperations(db)
      let attemptedId
      const create = (
        mode,
        slug,
        overrides = {},
        status = "published",
        attach = true
      ) =>
        items.save(
          null,
          null,
          {
            editorMode: mode,
            status,
            imageId: null,
            translations: {
              ar: {
                name: slug,
                slug,
                description: "",
                seoTitle: "",
                seoDescription: "",
                imageAlt: "",
              },
            },
          },
          async (database, id, session, item) => {
            attemptedId = id
            if (mode === "digital" && attach)
              await assignDigitalFile(
                database,
                id,
                { id: randomUUID(), name: "guide.pdf", byteLength: 10 },
                session
              )
            await initializeProductSale(
              database,
              session,
              item,
              {
                currency: "USD",
                decimal: "12.34",
                sku: slug,
                quantity: mode === "ready" ? "7" : null,
                ...overrides,
              },
              commerce,
              service
            )
          }
        )
      for (const mode of ["ready", "made-to-order", "digital"]) {
        const item = await create(mode, mode)
        const offers = (await commerce.offers(item.id)).items
        assert.equal(offers.length, 1)
        assert.equal(offers[0].variantId, null)
        assert.equal(offers[0].mode, mode)
        assert.equal(offers[0].labels.ar, mode)
        const [quote] = await quoteOffers(
          db,
          [offers[0].id],
          market.id,
          "USD",
          "ar",
          ["ar", "en"]
        )
        assert.equal(quote.money.minor, "1234")
        assert.equal((await commerce.simpleSku(item.id)).sku, mode)
        const stock = await inventory.readStock({
          itemId: item.id,
          variantId: null,
        })
        if (mode === "ready") assert.equal(stock.onHand, 7)
        else assert.equal(stock, null)
      }
      const draft = await create(
        "ready",
        "draft",
        { quantity: "0", decimal: "0", sku: null },
        "draft"
      )
      assert.equal(
        (await inventory.readStock({ itemId: draft.id, variantId: null }))
          .onHand,
        0
      )
      assert.equal((await commerce.offers(draft.id)).items[0].status, "draft")
      assert.equal((await commerce.simpleSku(draft.id)).sku, null)
      for (const [mode, overrides, code] of [
        ["ready", { decimal: "12.345" }, "invalid"],
        ["ready", { currency: "EUR" }, "invalid"],
        ["ready", { quantity: "-1" }, "invalid"],
        ["ready", { sku: "ready" }, "duplicateSku"],
        ["digital", { quantity: "2" }, "invalid"],
        ["made-to-order", { quantity: "0" }, "invalid"],
      ]) {
        await assert.rejects(create(mode, "rollback", overrides), { code })
        assert.equal(await items.get(attemptedId), null)
        assert.deepEqual((await commerce.offers(attemptedId)).items, [])
        assert.equal((await commerce.simpleSku(attemptedId)).sku, null)
        assert.equal(
          await inventory.readStock({ itemId: attemptedId, variantId: null }),
          null
        )
      }
      await assert.rejects(
        create("digital", "no-file", {}, "published", false),
        { code: "missingDigitalFile" }
      )
      restrict(Object.values(C).filter((cap) => cap !== C.pricingWrite))
      await assert.rejects(create("ready", "unauthorized"), {
        code: "forbidden",
      })
      assert.equal(await items.get(attemptedId), null)
    })
)

test("option libraries copy groups and explicit combinations independently of product sale data", live, () =>
  fixture(async ({ db, service, commerce, items, market }) => {
    const locales = ["ar","en"]
    await writePricingSettings(db, 0, {country:"US",currency:"USD"})
    const group = {labels:{ar:"المقاس",en:"Size"},values:[{ar:"صغير",en:"Small"},{ar:"وسط",en:"Medium"}],selected:null}
    const plain = await saveBlueprint(db,locales,{groups:[group]})
    const combo = await saveBlueprint(db,locales,{groups:[{...group,selected:1}]})
    assert.equal((await saveBlueprint(db, locales, combo)).id,combo.id)
    assert.equal((await listBlueprints(db,null)).items.length,2)
    const create = (slug, blueprint) => items.save(null,null,{
      editorMode:"ready",status:"published",imageId:null,translations:{ar:{name:slug,slug,description:"",seoTitle:"",seoDescription:"",imageAlt:""}},
    }, async (database,id,session,item) => {
      const variantId = await applyBlueprint(database,session,commerce,locales,blueprint,id,item.status,slug)
      await initializeProductSale(database,session,item,{currency:"USD",decimal:"19.95",sku:slug,quantity:"3",variantId},commerce,service)
    })
    const simple = await create("small",plain)
    assert.equal((await commerce.variants(simple.id)).items.length,0)
    const first = await create("medium",combo)
    const second = await create("another",combo)
    const [v] = (await commerce.variants(first.id)).items
    assert.equal(v.sku,"medium")
    assert.equal(v.choiceLabels[0].value.en,"Medium")
    assert.notEqual(v.id,(await commerce.variants(second.id)).items[0].id)
    const [offer]=(await commerce.offers(first.id)).items
    await checkBlueprint(db,locales,combo,first.id)
    await checkBlueprint(db,locales,{groups:[{...group, labels:{ar:"Color"}}]},first.id)
    await commerce.saveOption(first.id,null,null,null,{ar:"Color"})
    await checkBlueprint(db,locales,combo,first.id)
    const { status, translations, imageId } = first
    await items.save(first.id, first.revision, {status,translations,imageId}, async (database,id,session) => {
      assert.equal(await applyBlueprint(database,session,commerce,locales,combo,id,"draft",null),v.id)
    })
    assert.equal((await commerce.variants(first.id)).items.length, 1)
    assert.equal((await commerce.variants(first.id)).items[0].sku, "medium")
    await assert.rejects(commerce.saveOffer(first.id,null,null,{status:"draft",variantId:null,mode:"digital",labels:group.labels}), {code:"invalidSelection"})
    assert.equal(offer.variantId,v.id)
    assert.equal((await quoteOffers(db,[offer.id],market.id,"USD","ar",locales))[0].money.minor,"1995")
    const stocks = createInventoryOperations(db)
    assert.equal((await stocks.readStock({itemId:first.id,variantId:v.id})).onHand,3)
    assert.equal(await stocks.readStock({itemId:first.id,variantId:null}),null)
    await assert.rejects(create("invalid",{groups:[{...group,selected:9}]}),{code:"invalidSelection"})
    assert.equal(await db.collection("catalogItems").countDocuments({"translations.ar.slug":"invalid"}),0)
  })
)
