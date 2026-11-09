import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { getDatabase } from "@workspace/database/server"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { initializeItems } from "../src/items/initialize.ts"
import { createItemService } from "../src/items/server.ts"
import { initializeCommerce } from "../src/variants/initialize.ts"
import { createCommerceService } from "../src/variants/server.ts"
const live = {
  skip: !process.env.MONGODB_TEST_URI && "MONGODB_TEST_URI required",
}
const labels = { ar: "اسم", en: "Name" }
async function fixture(run) {
  const uri = process.env.MONGODB_TEST_URI
  assert.ok(
    uri && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(uri).hostname)
  )
  const config = {
    uri,
    name: `commerce_test_${randomUUID().replaceAll("-", "")}`,
  }
  const { client, db } = getDatabase(config)
  await client.connect()
  try {
    await db
      .collection("storeInstallation")
      .insertOne({ key: "store", status: "complete", defaultLocale: "ar" })
    await initializeItems(db, ["ar", "en"])
    await initializeCommerce(db)
    let allowed = Object.values(C)
    const authorize = async (required) => {
      if (required.some((cap) => !allowed.includes(cap)))
        throw Object.assign(new Error(), { code: "forbidden" })
      return "actor"
    }
    const service = createCommerceService({
      database: config,
      locales: ["ar", "en"],
      authorize,
    })
    const items = createItemService({
      database: config,
      locales: ["ar", "en"],
      authorize,
    })
    const item = await items.save(null, null, {
      status: "draft",
      imageId: null,
      translations: {
        ar: {
          name: "منتج",
          slug: "منتج",
          description: "",
          seoTitle: "",
          seoDescription: "",
          imageAlt: "",
        },
      },
    })
    const group = await service.saveOption(item.id, null, null, null, labels)
    const value = await service.saveOption(
      item.id,
      group.id,
      null,
      null,
      labels
    )
    const input = {
      status: "draft",
      sku: null,
      selections: { [group.id]: value.id },
    }
    await run({
      db,
      service,
      items,
      item,
      group,
      value,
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
  "commercial initialization is replayable and product references prevent deletion",
  live,
  () =>
    fixture(async ({ db, items, item }) => {
      await initializeCommerce(db)
      await assert.rejects(items.remove(item.id, item.revision), {
        code: "inUse",
      })
      assert.equal(await db.collection("accessGrants").countDocuments(), 0)
    })
)
test(
  "concurrent combinations and store-wide SKU uniqueness are database enforced",
  live,
  () =>
    fixture(async ({ service, item, input, group }) => {
      const results = await Promise.allSettled([
        service.saveVariant(item.id, null, null, input),
        service.saveVariant(item.id, null, null, input),
      ])
      assert.equal(results.filter((r) => r.status === "fulfilled").length, 1)
      assert.equal(
        results.find((r) => r.status === "rejected").reason.code,
        "duplicateCombination"
      )
      const first = results.find((r) => r.status === "fulfilled").value
      await service.saveVariant(item.id, first.id, first.revision, {
        ...input,
        sku: "Merchant-SKU",
      })
      const other = await service.saveOption(
        item.id,
        group.id,
        null,
        null,
        labels
      )
      await assert.rejects(
        service.saveVariant(item.id, null, null, {
          ...input,
          sku: "Merchant-SKU",
          selections: { [group.id]: other.id },
        }),
        { code: "duplicateSku" }
      )
    })
)
test(
  "publication freezes composition and structure, rejects stale edits and current capability loss",
  live,
  () =>
    fixture(async ({ service, item, input, group, value, restrict }) => {
      let row = await service.saveVariant(item.id, null, null, {
        ...input,
        status: "published",
      })
      const other = await service.saveOption(
        item.id,
        group.id,
        null,
        null,
        labels
      )
      await assert.rejects(
        service.saveVariant(item.id, row.id, row.revision, {
          ...input,
          status: "published",
          selections: { [group.id]: other.id },
        }),
        { code: "compositionLocked" }
      )
      await assert.rejects(
        service.saveOption(item.id, null, null, null, labels),
        { code: "compositionLocked" }
      )
      await assert.rejects(
        service.removeOption(item.id, value.id, value.revision),
        { code: "inUse" }
      )
      restrict([C.catalogWrite])
      await assert.rejects(
        service.saveVariant(item.id, row.id, row.revision, input),
        { code: "forbidden" }
      )
      restrict(Object.values(C))
      row = await service.saveVariant(item.id, row.id, row.revision, {
        ...input,
        status: "archived",
      })
      await assert.rejects(
        service.saveVariant(item.id, row.id, row.revision - 1, input),
        { code: "conflict" }
      )
    })
)
test(
  "physical offers preserve subject after publishing and protect used variants",
  live,
  () =>
    fixture(async ({ service, item, input, restrict }) => {
      const row = await service.saveVariant(item.id, null, null, input)
      const offer = await service.saveOffer(item.id, null, null, {
        variantId: row.id,
        status: "published",
        mode: "made-to-order",
        labels,
      })
      await assert.rejects(
        service.removeVariant(item.id, row.id, row.revision),
        { code: "inUse" }
      )
      await assert.rejects(
        service.saveOffer(item.id, offer.id, offer.revision, {
          variantId: null,
          status: "published",
          mode: "ready",
          labels,
        }),
        { code: "compositionLocked" }
      )
      restrict([C.offersWrite])
      await assert.rejects(
        service.saveOffer(item.id, offer.id, offer.revision, {
          variantId: row.id,
          status: "draft",
          mode: "made-to-order",
          labels,
        }),
        { code: "forbidden" }
      )
    })
)

test(
  "public variants filter translation before the page limit and hide SKU and actors",
  live,
  () =>
    fixture(async ({ db, service, items, item, input, group }) => {
      const { readPublicCommerce } = await import("../src/variants/public.ts")
      const translation = {
        name: "Product",
        slug: "product",
        description: "",
        seoTitle: "",
        seoDescription: "",
        imageAlt: "",
      }
      await items.save(item.id, item.revision, {
        status: "published",
        imageId: null,
        translations: { ar: translation, en: translation },
      })
      let selected
      for (let index = 0; index < 22; index++) {
        const value = await service.saveOption(
          item.id,
          group.id,
          null,
          null,
          index === 0 ? { ar: "بدون ترجمة" } : labels
        )
        const variant = await service.saveVariant(item.id, null, null, {
          ...input,
          status: "published",
          sku: `SKU-${index}`,
          selections: { [group.id]: value.id },
        })
        if (index === 1) selected = variant
      }
      await service.saveOffer(item.id, null, null, {
        variantId: selected.id,
        status: "published",
        mode: "ready",
        labels,
      })
      const query = { variant: null, variantsAfter: null, offersAfter: null }
      const first = await readPublicCommerce(
        db,
        item.id,
        "en",
        ["ar", "en"],
        query
      )
      assert.equal(first.variants.length, 20)
      assert.ok(first.variantsNext)
      const second = await readPublicCommerce(db, item.id, "en", ["ar", "en"], {
        ...query,
        variantsAfter: first.variantsNext,
      })
      assert.equal(second.variants.length, 1)
      const resolved = await readPublicCommerce(
        db,
        item.id,
        "en",
        ["ar", "en"],
        { ...query, variant: selected.id }
      )
      assert.equal(resolved.offers.length, 1)
      assert.equal(resolved.selected.id, selected.id)
      assert.equal(resolved.selected.sku, undefined)
      assert.equal(resolved.selected.updatedBy, undefined)
      await service.saveVariant(item.id, selected.id, selected.revision, {
        ...input,
        status: "archived",
        sku: selected.sku,
        selections: selected.selections,
      })
      await assert.rejects(
        readPublicCommerce(db, item.id, "en", ["ar", "en"], {
          ...query,
          variant: selected.id,
        }),
        { code: "invalidSelection" }
      )
    })
)
test("product deletion races safely with option creation", live, () =>
  fixture(async ({ db, service, items, item, group, value }) => {
    await service.removeOption(item.id, value.id, value.revision)
    await service.removeOption(item.id, group.id, group.revision)
    const results = await Promise.allSettled([
      items.remove(item.id, item.revision),
      service.saveOption(item.id, null, null, null, labels),
    ])
    assert.equal(
      results.filter((result) => result.status === "fulfilled").length,
      1
    )
    if (await db.collection("catalogOptions").findOne({ itemId: item.id }))
      assert.ok(await items.get(item.id))
  })
)

test(
  "simple and variant SKU share one unique registry, allow omission and enforce revisions",
  live,
  () =>
    fixture(async ({ service, item, input, db }) => {
      assert.deepEqual(await service.simpleSku(item.id), {
        sku: null,
        revision: 0,
      })
      let sku = await service.saveSimpleSku(item.id, 0, "SKU-shared")
      await assert.rejects(
        service.saveVariant(item.id, null, null, {
          ...input,
          sku: "SKU-shared",
        }),
        { code: "duplicateSku" }
      )
      await assert.rejects(service.saveSimpleSku(item.id, 0, "Other"), {
        code: "conflict",
      })
      sku = await service.saveSimpleSku(item.id, sku.revision, null)
      assert.equal(sku.sku, null)
      await service.saveVariant(item.id, null, null, {
        ...input,
        sku: "SKU-shared",
      })
      await db.collection("catalogCommerceState").deleteMany({})
      await assert.rejects(
        service.saveSimpleSku(item.id, sku.revision, "Other"),
        { code: "notInitialized" }
      )
    })
)
