import assert from "node:assert/strict"
import test from "node:test"
import { randomUUID } from "node:crypto"
import { promisify } from "node:util"
import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"
import { ObjectId } from "mongodb"
import { getDatabase } from "@workspace/database/server"
import {
  CAPABILITIES as C,
  OWNER_CAPABILITIES,
  resolveAdminAccess,
} from "@workspace/auth/access"
import { validateCategory } from "../src/catalog/categories/validation.ts"
import { initializeCategories } from "../src/catalog/categories/initialize.ts"
import {
  createCategoryService,
  readPublicCategory,
  categoryUsesMedia,
  publicCategoryUsesMedia,
} from "../src/catalog/categories/server.ts"
import { CategoryError } from "../src/catalog/categories/contracts.ts"
import {
  listPublicCategories,
  readCategorySitemapBatch,
  parseCategoryCursor,
} from "../src/catalog/categories/public.ts"
import { completeCategoryRevalidation } from "../src/catalog/categories/server.ts"

const locales = ["ar", "en"]
const translation = (slug) => ({
  name: slug,
  slug,
  description: "Description",
  seoTitle: "",
  seoDescription: "",
  imageAlt: "Image",
})
const input = (slug, changes = {}) => ({
  parentId: null,
  position: 0,
  imageId: null,
  status: "draft",
  translations: { ar: translation(slug) },
  ...changes,
})
const values = ({ parentId, position, status, imageId, translations }) => ({
  parentId,
  position,
  status,
  imageId,
  translations,
})
const hasCode = (code) => (error) =>
  error instanceof CategoryError && error.code === code
const live = {
  skip: !process.env.MONGODB_TEST_URI && "MONGODB_TEST_URI is not configured",
}
async function fixture(run, initialize = true) {
  const uri = process.env.MONGODB_TEST_URI
  const host = new URL(uri).hostname
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(host),
    "Catalog tests only use a local replica set"
  )
  const config = {
    uri,
    name: `catalog_test_${randomUUID().replaceAll("-", "")}`,
  }
  const { client, db } = getDatabase(config)
  await client.connect()
  try {
    await db
      .collection("storeInstallation")
      .insertOne({ key: "store", status: "complete", defaultLocale: "ar" })
    const userId = randomUUID()
    await db
      .collection("accessGrants")
      .insertOne({ userId, disabled: false, capabilities: OWNER_CAPABILITIES })
    const authorize = async (required) => {
      const access = await resolveAdminAccess(
        userId,
        (id) => db.collection("accessGrants").findOne({ userId: id }),
        required
      )
      if (access.status !== "authorized") throw new CategoryError("forbidden")
      return access.userId
    }
    if (initialize) await initializeCategories(db, locales)
    await run({
      config,
      client,
      db,
      userId,
      service: createCategoryService({ database: config, locales, authorize }),
    })
  } finally {
    await db.dropDatabase()
    await client.close()
  }
}

test(
  "public category lists and sitemap batches include only actual visible translations",
  live,
  async () =>
    fixture(async ({ db, service }) => {
      const parent = await service.save(
        null,
        null,
        input("parent", { status: "published" })
      )
      const child = await service.save(
        null,
        null,
        input("child", {
          parentId: parent.id,
          status: "published",
          translations: {
            ar: translation("child"),
            en: translation("english-child"),
          },
        })
      )
      const page = await listPublicCategories(
        db,
        "ar",
        parent.id,
        null,
        locales
      )
      assert.deepEqual(
        page.items.map((item) => item.id),
        [child.id]
      )
      assert.deepEqual(page.items[0].translatedSlugs, { ar: "child" })
      assert.deepEqual(
        (await listPublicCategories(db, "en", parent.id, null, locales)).items,
        []
      )
      const batch = await readCategorySitemapBatch(db, 0, 1, locales)
      assert.equal(batch.length, 1)
      assert.ok(!("createdBy" in batch[0]))
      assert.ok(Number.isFinite(Date.parse(batch[0].updatedAt)))
      assert.deepEqual(parseCategoryCursor(`0:${child.id}`), {
        position: 0,
        id: child.id,
      })
      for (const cursor of [
        [],
        "-1:invalid",
        `0:${child.id}:extra`,
        `1e9:${child.id}`,
      ])
        assert.throws(() => parseCategoryCursor(cursor), hasCode("invalid"))
      await service.save(parent.id, parent.revision, {
        ...values(parent),
        status: "archived",
      })
      assert.deepEqual(
        (await listPublicCategories(db, "ar", parent.id, null, locales)).items,
        []
      )
      assert.deepEqual(await readCategorySitemapBatch(db, 0, 20, locales), [])
    })
)

test(
  "failed invalidation preserves commit and an older acknowledgement cannot clear a newer revision",
  live,
  async () =>
    fixture(async ({ db, service }) => {
      const saved = await service.save(null, null, input("saved"))
      assert.equal(
        await completeCategoryRevalidation(db, async () => {
          throw new Error("offline")
        }),
        false
      )
      assert.equal((await service.publication()).revalidationPending, true)
      assert.equal((await service.get(saved.id)).translations.ar.name, "saved")
      assert.equal(
        await completeCategoryRevalidation(db, async () => {
          await service.save(null, null, input("newer"))
        }),
        false
      )
      assert.equal((await service.publication()).revalidationPending, true)
      assert.equal(await completeCategoryRevalidation(db, async () => {}), true)
      assert.equal((await service.publication()).revalidationPending, false)
      assert.equal(await db.collection("categories").countDocuments(), 2)
    })
)

test("category validation rejects operators, unsupported languages, incomplete content and unsafe slugs", () => {
  assert.equal(
    validateCategory(input("تصنيف-عربي"), locales, "ar").translations.ar.slug,
    "تصنيف-عربي"
  )
  for (const value of [
    null,
    { ...input("valid"), $set: {} },
    input("../escape"),
    input("encoded%2Fslash"),
    input("valid", { translations: { en: translation("english") } }),
    input("valid", {
      translations: { ar: translation("valid"), xx: translation("unknown") },
    }),
    input("valid", { position: NaN }),
    input("valid", {
      translations: { ar: { ...translation("valid"), name: { $ne: null } } },
    }),
  ]) {
    assert.throws(
      () => validateCategory(value, locales, "ar"),
      hasCode("invalid")
    )
  }
})

test(
  "catalog requires explicit initialization; repeated initialization preserves data and grants",
  live,
  async () =>
    fixture(async ({ db, service }) => {
      assert.equal((await service.list(null)).initialized, false)
      await assert.rejects(
        service.save(null, null, input("before")),
        hasCode("notInitialized")
      )
      await initializeCategories(db, locales)
      const created = await service.save(null, null, input("after"))
      await initializeCategories(db, locales)
      assert.equal((await service.get(created.id)).revision, 1)
    }, false)
)

test(
  "unique localized slugs and revisions prevent duplicate categories and lost edits",
  live,
  async () =>
    fixture(async ({ service, db }) => {
      const row = await service.save(null, null, input("first"))
      await assert.rejects(
        service.save(null, null, input("first")),
        hasCode("duplicateSlug")
      )
      const saved = await service.save(row.id, row.revision, input("changed"))
      await assert.rejects(
        service.save(row.id, row.revision, input("stale")),
        hasCode("conflict")
      )
      assert.equal((await service.get(row.id)).translations.ar.slug, "changed")
      assert.equal(saved.revision, 2)
      assert.equal(await db.collection("categories").countDocuments(), 1)
    })
)

test(
  "concurrent moves cannot create a cycle and parents cannot be deleted",
  live,
  async () =>
    fixture(async ({ service }) => {
      const a = await service.save(null, null, input("alpha")),
        b = await service.save(null, null, input("beta"))
      const moves = await Promise.allSettled([
        service.save(a.id, a.revision, { ...values(a), parentId: b.id }),
        service.save(b.id, b.revision, { ...values(b), parentId: a.id }),
      ])
      assert.equal(
        moves.filter((result) => result.status === "fulfilled").length,
        1
      )
      assert.equal(
        moves.find((result) => result.status === "rejected").reason.code,
        "invalidParent"
      )
      const parent = (await service.get(a.id)).parentId
        ? await service.get(b.id)
        : await service.get(a.id)
      await assert.rejects(
        service.remove(parent.id, parent.revision),
        hasCode("inUse")
      )
    })
)

test(
  "publication is language-aware, respects hidden ancestors and locks historical slugs",
  live,
  async () =>
    fixture(async ({ db, service }) => {
      const parent = await service.save(null, null, input("parent"))
      const child = await service.save(
        null,
        null,
        input("child", {
          parentId: parent.id,
          status: "published",
          translations: {
            ar: translation("child"),
            en: translation("child-en"),
          },
        })
      )
      assert.equal(await readPublicCategory(db, "ar", "child", locales), null)
      const publishedParent = await service.save(parent.id, parent.revision, {
        ...values(parent),
        status: "published",
      })
      const publicView = await readPublicCategory(db, "ar", "child", locales)
      assert.equal(publicView.name, "child")
      assert.equal("createdBy" in publicView, false)
      assert.equal(
        await readPublicCategory(db, "en", "child-en", locales),
        null
      )
      await assert.rejects(
        service.save(
          child.id,
          child.revision,
          input("renamed", { status: "published", parentId: parent.id })
        ),
        hasCode("slugLocked")
      )
      await assert.rejects(
        service.remove(child.id, child.revision),
        hasCode("inUse")
      )
      await service.save(parent.id, publishedParent.revision, {
        ...values(publishedParent),
        status: "archived",
      })
      assert.equal(await readPublicCategory(db, "ar", "child", locales), null)
    })
)

test(
  "every call reads current category capabilities and publishing is separate from editing",
  live,
  async () =>
    fixture(async ({ service, db, userId }) => {
      await db.collection("accessGrants").updateOne(
        { userId },
        {
          $set: {
            capabilities: [C.access, C.categoriesRead, C.categoriesWrite],
          },
        }
      )
      const row = await service.save(null, null, input("draft"))
      await assert.rejects(
        service.save(row.id, row.revision, {
          ...values(row),
          status: "published",
        }),
        hasCode("forbidden")
      )
      await db
        .collection("accessGrants")
        .updateOne({ userId }, { $set: { capabilities: [C.access] } })
      await assert.rejects(service.list(null), hasCode("forbidden"))
      await assert.rejects(service.get(row.id), hasCode("forbidden"))
      await assert.rejects(
        service.save(null, null, input("blocked")),
        hasCode("forbidden")
      )
    })
)

test(
  "images must be ready and referenced media stays protected across hidden categories",
  live,
  async () =>
    fixture(async ({ service, db }) => {
      const imageId = randomUUID()
      await db
        .collection("storeMedia")
        .insertOne({ _id: imageId, state: "pending" })
      await assert.rejects(
        service.save(null, null, input("image", { imageId })),
        hasCode("invalidImage")
      )
      await db
        .collection("storeMedia")
        .updateOne({ _id: imageId }, { $set: { state: "ready" } })
      const row = await service.save(null, null, input("image", { imageId }))
      assert.equal(await categoryUsesMedia(db, imageId), true)
      assert.equal(await publicCategoryUsesMedia(db, imageId, locales), false)
      await service.save(row.id, row.revision, {
        ...values(row),
        status: "published",
      })
      assert.equal(await publicCategoryUsesMedia(db, imageId, locales), true)
      assert.equal(
        (await db.collection("storeMedia").findOne({ _id: imageId }))
          .referenceRevision,
        2
      )
    })
)

test(
  "sibling pagination is stable with equal positions and deletion releases draft slugs",
  live,
  async () =>
    fixture(async ({ service }) => {
      for (let index = 0; index < 22; index++)
        await service.save(null, null, input(`category-${index}`))
      const first = await service.list(null),
        next = await service.list(null, first.next)
      assert.equal(first.items.length, 20)
      assert.equal(next.items.length, 2)
      assert.equal(
        new Set([...first.items, ...next.items].map((item) => item.id)).size,
        22
      )
      const row = first.items[0]
      await service.remove(row.id, row.revision)
      await service.save(null, null, values(row))
    })
)

test(
  "operator initialization never grants implicitly and its explicit flag updates only the owner",
  live,
  async () =>
    fixture(async ({ db, config }) => {
      const owner = new ObjectId(),
        other = new ObjectId()
      await db.collection("user").insertMany([{ _id: owner }, { _id: other }])
      await db
        .collection("storeInstallation")
        .updateOne({ key: "store" }, { $set: { ownerId: owner.toString() } })
      await db.collection("accessGrants").insertMany(
        [owner, other].map((id) => ({
          userId: id.toString(),
          disabled: false,
          capabilities: [C.access, C.grantsWrite],
        }))
      )
      const env = {
        ...process.env,
        MONGODB_URI: config.uri,
        MONGODB_DATABASE: config.name,
      }
      const script = fileURLToPath(
        new URL("../../../scripts/initialize-categories.mjs", import.meta.url)
      )
      const run = (...flags) =>
        promisify(execFile)(
          process.execPath,
          ["--conditions=react-server", script, ...flags],
          { env }
        )
      await run()
      assert.deepEqual(
        (
          await db
            .collection("accessGrants")
            .findOne({ userId: owner.toString() })
        ).capabilities,
        [C.access, C.grantsWrite]
      )
      await run("--grant-owner")
      assert.ok(
        (
          await db
            .collection("accessGrants")
            .findOne({ userId: owner.toString() })
        ).capabilities.includes(C.categoriesPublish)
      )
      assert.deepEqual(
        (
          await db
            .collection("accessGrants")
            .findOne({ userId: other.toString() })
        ).capabilities,
        [C.access, C.grantsWrite]
      )
    })
)
