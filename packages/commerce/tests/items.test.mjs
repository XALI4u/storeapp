import assert from "node:assert/strict"
import test from "node:test"
import { randomUUID } from "node:crypto"
import { getDatabase } from "@workspace/database/server"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { initializeItems } from "../src/catalog/items/initialize.ts"
import { initializeCategories } from "../src/catalog/categories/initialize.ts"
import { createCategoryService } from "../src/catalog/categories/server.ts"
import {
  createItemService,
  itemUsesMedia,
  completeItemRevalidation,
} from "../src/catalog/items/server.ts"
import { assignDigitalFile, readDigitalFiles } from "../src/catalog/items/digital-file.ts"
import { validateItem } from "../src/catalog/items/validation.ts"
const text = (slug) => ({
  name: slug,
  slug,
  description: "",
  seoTitle: "",
  seoDescription: "",
  imageAlt: "",
})
const input = (slug) => ({
  status: "draft",
  imageId: null,
  translations: { ar: text(slug) },
})
const values = ({ status, imageId, translations }) => ({
  status,
  imageId,
  translations,
})
const code = (expected) => (error) => error.code === expected
async function fixture(run) {
  const uri = process.env.MONGODB_TEST_URI
  assert.ok(
    uri && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(uri).hostname)
  )
  const config = {
    uri,
    name: `catalog_items_test_${randomUUID().replaceAll("-", "")}`,
  }
  const { db, client } = getDatabase(config)
  await client.connect()
  try {
    await db
      .collection("storeInstallation")
      .insertOne({ key: "store", status: "complete", defaultLocale: "ar" })
    await initializeCategories(db, ["ar", "en"])
    await initializeItems(db, ["ar", "en"])
    let allowed = Object.values(C)
    const authorize = async (required) => {
      if (required.some((cap) => !allowed.includes(cap)))
        throw Object.assign(new Error("forbidden"), { code: "forbidden" })
      return "test-actor"
    }
    const service = createItemService({
      database: config,
      locales: ["ar", "en"],
      authorize,
    })
    const categories = createCategoryService({
      database: config,
      locales: ["ar", "en"],
      authorize,
    })
    await run({
      db,
      service,
      categories,
      restrict: (caps) => {
        allowed = caps
      },
    })
  } finally {
    await db.dropDatabase()
    await client.close()
  }
}
const live = {
  skip: !process.env.MONGODB_TEST_URI && "MONGODB_TEST_URI is required",
}
test("item content rejects injected fields, unsupported or absent default translation and unsafe slug", () => {
  for (const raw of [
    { ...input("one"), price: 100 },
    { ...input("one"), editorMode: "unsupported" },
    { ...input("one"), translations: { fr: text("one") } },
    input("../one"),
  ])
    assert.throws(() => validateItem(raw, ["ar", "en"], "ar"), code("invalid"))
})
test("creation commits the digital assignment with the item and rolls both back on failure", live, () =>
  fixture(async ({ db, service }) => {
    const file = { id: randomUUID(), name: "guide.pdf", byteLength: 256 }
    const assign = (database, id, session) => assignDigitalFile(database, id, file, session)
    const draft = { ...input("guide"), editorMode: "digital" }
    let abortedId
    await assert.rejects(service.save(null, null, draft, async (database, id, session) => {
      abortedId = id
      await assign(database, id, session)
      throw new Error("assignment aborted")
    }), /assignment aborted/)
    assert.equal(await service.get(abortedId), null)
    assert.equal((await readDigitalFiles(db, [abortedId])).size, 0)
    const item = await service.save(null, null, draft, assign)
    assert.deepEqual((await readDigitalFiles(db, [item.id])).get(item.id), file)
  })
)
test("the admin editor mode survives edits from clients that omit it", live, () =>
  fixture(async ({ service }) => {
    const product = await service.save(null, null, { ...input("guide"), editorMode: "digital" })
    await assert.rejects(service.save(product.id, product.revision, { ...input("guide"), editorMode: "ready" }), code("invalid"))
    await service.save(product.id, product.revision, input("guide"))
    assert.equal((await service.get(product.id)).editorMode, "digital")
    assert.equal((await service.list()).items[0].editorMode, "digital")
  })
)
test(
  "item initialization is repeatable and duplicate slugs remain rejected",
  live,
  () =>
    fixture(async ({ db, service }) => {
      await service.save(null, null, input("one"))
      await initializeItems(db, ["ar", "en"])
      await assert.rejects(
        service.save(null, null, input("one")),
        code("duplicateSlug")
      )
      assert.equal((await service.list()).items.length, 1)
    })
)
test(
  "publication locks slugs, requires current publish authority and preserves revisions",
  live,
  () =>
    fixture(async ({ service, restrict }) => {
      let row = await service.save(null, null, input("one"))
      row = await service.save(row.id, row.revision, {
        ...values(row),
        status: "published",
      })
      await assert.rejects(
        service.save(row.id, row.revision, input("two")),
        code("slugLocked")
      )
      restrict([C.catalogWrite])
      await assert.rejects(
        service.save(row.id, row.revision, values(row)),
        code("forbidden")
      )
      restrict(Object.values(C))
      const outcomes = await Promise.allSettled([
        service.save(row.id, row.revision, values(row)),
        service.save(row.id, row.revision, values(row)),
      ])
      assert.equal(
        outcomes.filter((result) => result.status === "fulfilled").length,
        1
      )
      assert.equal(
        outcomes.find((result) => result.status === "rejected").reason.code,
        "conflict"
      )
    })
)
test(
  "category links protect deletion, reject stale revisions and require explicit unlink",
  live,
  () =>
    fixture(async ({ service, categories }) => {
      const row = await service.save(null, null, input("one"))
      const category = await categories.save(null, null, {
        ...input("category"),
        parentId: null,
        position: 0,
      })
      const linked = await service.linkCategory(
        row.id,
        category.id,
        row.revision,
        true
      )
      await assert.rejects(
        categories.remove(category.id, category.revision),
        code("inUse")
      )
      await assert.rejects(
        service.remove(row.id, linked.revision),
        code("inUse")
      )
      await assert.rejects(
        service.linkCategory(row.id, category.id, row.revision, true),
        code("conflict")
      )
      assert.deepEqual((await service.categories(row.id)).items, [category.id])
      const unlinked = await service.linkCategory(
        row.id,
        category.id,
        linked.revision,
        false
      )
      await categories.remove(category.id, category.revision)
      await service.remove(row.id, unlinked.revision)
    })
)
test(
  "concurrent category delete and item link cannot leave orphan references",
  live,
  () =>
    fixture(async ({ db, service, categories }) => {
      const row = await service.save(null, null, input("one"))
      const category = await categories.save(null, null, {
        ...input("category"),
        parentId: null,
        position: 0,
      })
      const results = await Promise.allSettled([
        categories.remove(category.id, category.revision),
        service.linkCategory(row.id, category.id, row.revision, true),
      ])
      assert.equal(
        results.filter((result) => result.status === "fulfilled").length,
        1
      )
      if (
        await db.collection("catalogItemCategories").findOne({ itemId: row.id })
      )
        assert.ok(await categories.get(category.id))
    })
)
test(
  "ready image references are protected, pending images rejected, invalidation does not acknowledge newer writes",
  live,
  () =>
    fixture(async ({ db, service }) => {
      const id = randomUUID()
      await db.collection("storeMedia").insertOne({ _id: id, state: "pending" })
      const raw = {
        ...input("one"),
        imageId: id,
        translations: { ar: { ...text("one"), imageAlt: "cover" } },
      }
      await assert.rejects(service.save(null, null, raw), code("invalidImage"))
      await db
        .collection("storeMedia")
        .updateOne({ _id: id }, { $set: { state: "ready" } })
      const row = await service.save(null, null, raw)
      assert.equal(await itemUsesMedia(db, id), true)
      assert.equal(
        await completeItemRevalidation(db, async () => {
          throw new Error("offline")
        }),
        false
      )
      assert.equal(
        await completeItemRevalidation(db, async () => {
          await service.save(row.id, row.revision, values(row))
        }),
        false
      )
      assert.equal(await completeItemRevalidation(db, async () => {}), true)
    })
)

test(
  "public item pages filter translations and drafts before pagination and hide internal fields",
  live,
  () =>
    fixture(async ({ db, service, categories }) => {
      const { readPublicItem, listPublicItems } =
        await import("../src/catalog/items/public.ts")
      const category = await categories.save(null, null, {
        ...input("category"),
        status: "published",
        parentId: null,
        position: 0,
      })
      for (let index = 0; index < 23; index++) {
        const row = await service.save(null, null, {
          ...input(`item-${index}`),
          status: index < 2 ? "draft" : "published",
        })
        await service.linkCategory(row.id, category.id, row.revision, true)
      }
      const first = await listPublicItems(db, "ar", ["ar", "en"], {
        categoryId: category.id,
      })
      assert.equal(first.items.length, 20)
      assert.ok(first.next)
      const second = await listPublicItems(db, "ar", ["ar", "en"], {
        categoryId: category.id,
        after: first.next,
      })
      assert.equal(second.items.length, 1)
      assert.equal(second.next, null)
      assert.equal(
        new Set([...first.items, ...second.items].map((row) => row.id)).size,
        21
      )
      const row = await readPublicItem(db, "ar", first.items[0].slug, [
        "ar",
        "en",
      ])
      assert.equal(row.createdBy, undefined)
      assert.equal(row.revision, undefined)
      assert.deepEqual(Object.keys(row.translatedSlugs), ["ar"])
      assert.equal(await readPublicItem(db, "en", row.slug, ["ar", "en"]), null)
      await categories.save(category.id, category.revision, {
        ...input("category"),
        status: "archived",
        parentId: null,
        position: 0,
      })
      assert.deepEqual(
        (
          await listPublicItems(db, "ar", ["ar", "en"], {
            categoryId: category.id,
          })
        ).items,
        []
      )
      assert.ok(await readPublicItem(db, "ar", row.slug, ["ar", "en"]))
    })
)

test(
  "real media deletion reservation races safely with item image assignment",
  live,
  () =>
    fixture(async ({ db, service }) => {
      const { beginMediaDeletion } =
        await import("../../../apps/admin/features/media/deletion.ts")
      const id = randomUUID()
      await db.collection("storeMedia").insertOne({ _id: id, state: "ready" })
      const raw = {
        ...input("race"),
        imageId: id,
        translations: { ar: { ...text("race"), imageAlt: "cover" } },
      }
      const results = await Promise.allSettled([
        beginMediaDeletion(db, id),
        service.save(null, null, raw),
      ])
      const media = await db.collection("storeMedia").findOne({ _id: id })
      const reference = await db
        .collection("catalogItems")
        .findOne({ imageId: id })
      if (reference) {
        assert.equal(media.state, "ready")
        assert.equal(results[0].value.status, "inUse")
      } else {
        assert.equal(media.state, "deleting")
        assert.equal(results[1].reason.code, "invalidImage")
      }
    })
)
test("category product traversal uses category and item indexes", live, () =>
  fixture(async ({ db }) => {
    const result = await db
      .collection("catalogItemCategories")
      .find({ categoryId: randomUUID(), itemId: { $gt: randomUUID() } })
      .sort({ itemId: 1 })
      .explain("queryPlanner")
    assert.match(
      JSON.stringify(result.queryPlanner.winningPlan),
      /category_items/
    )
  })
)

test("initial category selection shares creation and rolls back when missing or unauthorized", live, () =>
  fixture(async ({service,categories,restrict}) => {
    const category = await categories.save(null,null,{...input("group"),parentId:null,position:0})
    const product = await service.save(null,null,input("categorized"),undefined,category.id)
    assert.deepEqual((await service.categories(product.id)).items,[category.id])
    await assert.rejects(service.save(null,null,input("invalid"),undefined,randomUUID()),code("invalidCategory"))
    restrict([C.catalogRead,C.catalogWrite])
    await assert.rejects(service.save(null,null,input("invalid"),undefined,category.id),code("forbidden"))
    assert.equal((await service.list()).items.length,1)
  })
)
