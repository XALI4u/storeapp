import {
  readPricingSettings,
  writePricingSettings,
} from "@workspace/commerce/pricing/settings"
import { DEFAULT_PRICE_MARKET } from "@workspace/commerce/pricing"
import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { getDatabase } from "@workspace/database/server"
import { initializeItems } from "@workspace/commerce/catalog/items/initialize"
import { createItemService } from "@workspace/commerce/catalog/items/server"
import { initializeCommerce } from "@workspace/commerce/catalog/variants/initialize"
import { createCommerceService } from "@workspace/commerce/catalog/variants/server"
import { initializeMarkets } from "@workspace/commerce/markets/initialize"
import { createMarketService } from "@workspace/commerce/markets/server"
import { initializePricing } from "@workspace/commerce/pricing/initialize"
import { createPricingService } from "@workspace/commerce/pricing/server"
import { initializeCarts } from "../src/carts/initialize.ts"
import { createCartService } from "../src/carts/server.ts"
import { reviewCart } from "../src/carts/review.ts"
const live = {
  skip: !process.env.MONGODB_TEST_URI && "MONGODB_TEST_URI required",
}
async function fixture(run) {
  const uri = process.env.MONGODB_TEST_URI
  assert.ok(
    uri && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(uri).hostname)
  )
  const config = { uri, name: `carts_test_${randomUUID().replaceAll("-", "")}` }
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
    await initializeCarts(db)
    const authorize = async () => "operator",
      items = createItemService({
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
      pricing = createPricingService({ database: config, authorize })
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
      }),
      offer = await commerce.saveOffer(item.id, null, null, {
        variantId: null,
        status: "published",
        mode: "ready",
        labels: { ar: "عرض", en: "Offer" },
      }),
      market = await markets.save(null, null, {
        country: "US",
        currency: "USD",
        displayCurrencies: ["USD"],
        taxPolicy: "inclusive",
        enabled: true,
        labels: { ar: "سوق", en: "Market" },
      }),
      otherMarket = await markets.save(null, null, {
        country: "CA",
        currency: "CAD",
        displayCurrencies: ["CAD"],
        taxPolicy: "exclusive",
        enabled: true,
        labels: { ar: "آخر", en: "Other" },
      }),
      price = await pricing.save(null, null, {
        offerId: offer.id,
        marketId: market.id,
        currency: "USD",
        decimal: "99.95",
        enabled: true,
      })
    let user = "account-a"
    const service = createCartService({
      database: config,
      locales: ["ar", "en"],
      authorize: async () => user,
    })
    const input = {
      offerId: offer.id,
      marketId: market.id,
      currency: "USD",
      quantity: 1,
      operationId: randomUUID(),
    }
    await run({
      db,
      client,
      service,
      commerce,
      pricing,
      offer,
      market,
      otherMarket,
      price,
      input,
      user: (id) => {
        user = id
      },
    })
  } finally {
    await db.dropDatabase()
    await client.close()
  }
}
test("checkout resolves the owned cart revision and historical inventory identity", live, () =>
  fixture(async ({ service, input, client }) => {
    await service.add("ar", { ...input, quantity: 2 })
    const cart = await service.get("ar")
    const read = (revision) => client.withSession((session) =>
      session.withTransaction(() => service.checkoutQuote("ar", revision, session))
    )
    await assert.rejects(read(cart.revision - 1), { code: "conflict" })
    const quote = await read(cart.revision)
    assert.equal(quote.market.country, "US")
    assert.equal(quote.subtotal.minor, "19990")
    assert.equal(quote.lines[0].offerId, input.offerId)
    assert.ok(quote.lines[0].itemId)
    assert.equal(quote.lines[0].variantId, null)
    assert.equal(quote.lines[0].mode, "ready")
    assert.equal(quote.lines[0].unitPrice.minor, "9995")
  })
)
test(
  "cart belongs to the current account and denies guest or another account mutations",
  live,
  () =>
    fixture(async ({ service, input, user }) => {
      await service.add("en", input)
      const first = await service.get("en")
      assert.equal(first.lines.length, 1)
      assert.equal(first.userId, undefined)
      user("account-b")
      assert.equal((await service.get("en")).lines.length, 0)
      await assert.rejects(service.remove(input.offerId, first.revision), {
        code: "conflict",
      })
      user(null)
      await assert.rejects(service.get("en"), { code: "unauthenticated" })
      user("account-a")
      assert.equal((await service.get("en")).lines.length, 1)
    })
)
test(
  "concurrent and replayed additions are idempotent and bind the operation to its input",
  live,
  () =>
    fixture(async ({ db, service, input }) => {
      const results = await Promise.all([
        service.add("en", input),
        service.add("en", input),
      ])
      assert.equal(results[0].revision, results[1].revision)
      const first = await service.get("en")
      assert.equal(first.lines[0].quantity, 1)
      assert.equal(first.revision, 1)
      await assert.rejects(service.add("en", { ...input, quantity: 2 }), {
        code: "invalid",
      })
      await service.add("en", { ...input, operationId: randomUUID() })
      assert.equal((await service.get("en")).lines[0].quantity, 2)
      assert.equal(await db.collection("cartLines").countDocuments(), 1)
      await assert.rejects(
        service.add("en", { ...input, operationId: randomUUID(), total: 1 }),
        { code: "invalid" }
      )
    })
)
test(
  "quantity edits are revision checked and review keeps exact subtotal without enabling payment",
  live,
  () =>
    fixture(async ({ service, input }) => {
      await service.add("en", input)
      const results = await Promise.allSettled([
        service.setQuantity(input.offerId, 1, 2),
        service.setQuantity(input.offerId, 1, 3),
      ])
      assert.equal(
        results.filter((row) => row.status === "fulfilled").length,
        1
      )
      assert.equal(
        results.find((row) => row.status === "rejected").reason.code,
        "conflict"
      )
      const cart = await service.get("en"),
        review = await reviewCart(service, "en")
      assert.equal(
        review.subtotal.minor,
        (9995n * BigInt(cart.lines[0].quantity)).toString()
      )
      assert.equal(review.purchaseAvailable, false)
      await assert.rejects(
        service.setQuantity(input.offerId, cart.revision, 0),
        { code: "invalid" }
      )
      await assert.rejects(
        service.setQuantity(
          input.offerId,
          cart.revision,
          Number.MAX_SAFE_INTEGER + 1
        ),
        { code: "invalid" }
      )
    })
)
test(
  "switching market retains lines and resolves their availability from actual prices",
  live,
  () =>
    fixture(async ({ service, input, otherMarket, pricing, offer }) => {
      await service.add("en", input)
      await assert.rejects(
        service.add("en", {
          ...input,
          operationId: randomUUID(),
          marketId: otherMarket.id,
          currency: "CAD",
        }),
        { code: "unavailable" }
      )
      await service.changeMarket("en", 1, otherMarket.id, "CAD")
      let cart = await service.get("en")
      assert.equal(cart.lines.length, 1)
      assert.equal(cart.lines[0].available, false)
      assert.equal((await reviewCart(service, "en")).subtotal, null)
      await pricing.save(null, null, {
        offerId: offer.id,
        marketId: otherMarket.id,
        currency: "CAD",
        decimal: "50",
        enabled: true,
      })
      cart = await service.get("en")
      assert.equal(cart.lines[0].available, true)
      assert.equal(cart.lines[0].unit.minor, "5000")
    })
)
test(
  "price changes are revalidated and replay still acknowledges an already applied addition",
  live,
  () =>
    fixture(async ({ service, input, pricing, price, offer, market }) => {
      await service.add("en", input)
      await pricing.save(price.id, price.revision, {
        offerId: offer.id,
        marketId: market.id,
        currency: "USD",
        decimal: "99.95",
        enabled: false,
      })
      assert.equal((await service.get("en")).lines[0].available, false)
      assert.equal((await service.add("en", input)).revision, 1)
      assert.equal((await service.get("en")).revision, 1)
    })
)

test(
  "adding and editing quantities serialize through the same cart revision",
  live,
  () =>
    fixture(async ({ service, input }) => {
      await service.add("en", input)
      const results = await Promise.allSettled([
        service.add("en", { ...input, operationId: randomUUID() }),
        service.setQuantity(input.offerId, 1, 2),
      ])
      assert.equal(results[0].status, "fulfilled")
      const cart = await service.get("en")
      if (results[1].status === "fulfilled") {
        assert.equal(cart.lines[0].quantity, 3)
        assert.equal(cart.revision, 3)
      } else {
        assert.equal(results[1].reason.code, "conflict")
        assert.equal(cart.lines[0].quantity, 2)
        assert.equal(cart.revision, 2)
      }
    })
)

test(
  "bounded cart pages and review include all lines without truncating the subtotal",
  live,
  () =>
    fixture(async ({ service, commerce, pricing, offer, market, input }) => {
      for (let index = 0; index < 22; index++) {
        const next = await commerce.saveOffer(offer.itemId, null, null, {
          variantId: null,
          status: "published",
          mode: "ready",
          labels: { ar: `عرض ${index}`, en: `Offer ${index}` },
        })
        await pricing.save(null, null, {
          offerId: next.id,
          marketId: market.id,
          currency: "USD",
          decimal: "1.01",
          enabled: true,
        })
        await service.add("en", {
          ...input,
          offerId: next.id,
          operationId: randomUUID(),
        })
      }
      const first = await service.get("en")
      assert.equal(first.lines.length, 20)
      assert.ok(first.next)
      const second = await service.get("en", first.next)
      assert.equal(second.lines.length, 2)
      assert.equal(second.next, null)
      assert.equal(
        new Set([...first.lines, ...second.lines].map((line) => line.offerId))
          .size,
        22
      )
      const review = await reviewCart(service, "en")
      assert.equal(review.lineCount, 22)
      assert.equal(review.subtotal.minor, "2222")
      assert.equal(review.unavailableCount, 0)
    })
)

test(
  "store currency is fixed across cart and checkout, and a country override takes precedence",
  live,
  () =>
    fixture(
      async ({
        db,
        pricing,
        service,
        market,
        otherMarket,
        offer,
        price,
        input,
      }) => {
        const record = await readPricingSettings(db)
        await assert.rejects(
          writePricingSettings(db, record.revision, {
            country: market.country,
            currency: "CAD",
          }),
          { code: "conflict" }
        )
        await writePricingSettings(db, record.revision, {
          country: market.country,
          currency: "USD",
        })
        const unified = await pricing.save(null, null, {
          offerId: offer.id,
          marketId: DEFAULT_PRICE_MARKET,
          currency: "USD",
          decimal: "10",
          enabled: true,
        })
        await service.add("en", { ...input, currency: "CAD", quantity: 2 })
        let cart = await service.get("en")
        assert.equal(cart.lines[0].unit.minor, "9995")
        assert.equal(cart.currency, "USD")
        assert.equal((await reviewCart(service, "en")).subtotal.minor, "19990")

        await service.changeMarket("en", cart.revision, otherMarket.id, "CAD")
        cart = await service.get("en")
        assert.equal(cart.lines[0].quantity, 2)
        assert.equal(cart.lines[0].unit.minor, "1000")
        assert.equal((await reviewCart(service, "en")).subtotal.minor, "2000")
        await assert.rejects(
          pricing.save(null, null, {
            offerId: offer.id,
            marketId: otherMarket.id,
            currency: "CAD",
            decimal: "20",
            enabled: true,
          }),
          { code: "invalid" }
        )
        const override = await pricing.save(null, null, {
          offerId: offer.id,
          marketId: otherMarket.id,
          currency: "USD",
          decimal: "20",
          enabled: true,
        })
        assert.equal((await reviewCart(service, "en")).subtotal.minor, "4000")
        await pricing.save(override.id, override.revision, {
          offerId: offer.id,
          marketId: otherMarket.id,
          currency: "USD",
          decimal: "20",
          enabled: false,
        })
        const review = await reviewCart(service, "en")
        assert.equal(review.subtotal.minor, "2000")
        assert.equal(review.subtotal.currency, "USD")
        assert.equal(review.purchaseAvailable, false)
        assert.equal(unified.money.currency, price.money.currency)
      }
    )
)

test(
  "simulation checks ownership, saves once and clears the cart without creating a live order",
  live,
  () =>
    fixture(async ({ db, service, input, user }) => {
      await service.add("en", { ...input, quantity: 2 })
      const revision = (await service.get("en")).revision
      user("other")
      await assert.rejects(service.simulateCheckout("en", revision, "test"), {
        code: "unavailable",
      })
      user("account-a")
      const [first, second] = await Promise.all([
        service.simulateCheckout("en", revision, "test"),
        service.simulateCheckout("en", revision, "test"),
      ])
      assert.equal(first.id, second.id)
      await assert.rejects(
        service.simulateCheckout("en", revision, "another address"),
        { code: "conflict" }
      )
      assert.equal((await service.get("en")).lines.length, 0)
      const record = await db
        .collection("simulatedOrders")
        .findOne({ reference: first.id })
      assert.equal(record.subtotal.minor, "19990")
      assert.equal(record.payment, "simulated")
      assert.equal(record.shipping, "simulated")
      assert.equal(await db.collection("orders").countDocuments(), 0)
    })
)
