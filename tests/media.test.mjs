import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { fileURLToPath } from "node:url"
import { parseEnv } from "node:util"
import test from "node:test"

const admin = new URL("../apps/admin/", import.meta.url)
const sharp = createRequire(new URL("package.json", admin))("sharp")
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("@/"))
      specifier = new URL(`${specifier.slice(2)}.ts`, admin).href
    else if (
      specifier.startsWith("./") &&
      context.parentURL?.startsWith(admin.href)
    ) {
      const candidate = new URL(`${specifier}.ts`, context.parentURL)
      if (existsSync(fileURLToPath(candidate))) specifier = candidate.href
    }
    return next(specifier, context)
  },
})
test.after(() => hooks.deregister())

const { validateImage } = await import(
  new URL("features/media/image.ts", admin)
)
const { imagePolicy } = await import(new URL("features/media/policy.ts", admin))
const png = await sharp({
  create: { width: 24, height: 16, channels: 3, background: "red" },
})
  .png()
  .toBuffer()
const request = (body = png, contentType = "image/png") =>
  new Request("http://localhost/media", {
    method: "PUT",
    body,
    headers: { "content-type": contentType },
  })

test("validated images are decoded within the approved policy", async () => {
  const result = await validateImage(request())
  assert.equal(result.width, 24)
  assert.equal(result.height, 16)
  assert.deepEqual(result.body, png)
  await assert.rejects(validateImage(request(png, "image/jpeg")), {
    code: "invalid",
  })
  await assert.rejects(validateImage(request(Buffer.from("<svg/>"))), {
    code: "invalid",
  })
  await assert.rejects(validateImage(request(png.subarray(0, 32))), {
    code: "invalid",
  })
  await assert.rejects(
    validateImage(request(Buffer.alloc(imagePolicy.maxBytes + 1))),
    { code: "tooLarge" }
  )
  const wide = await sharp({
    create: {
      width: imagePolicy.maxDimension + 1,
      height: 1,
      channels: 3,
      background: "red",
    },
  })
    .png()
    .toBuffer()
  await assert.rejects(validateImage(request(wide)), { code: "tooLarge" })
})

const envPath = process.env.STOREAPP_MEDIA_R2_ENV
test(
  "isolated MongoDB and R2 preserve media across upload retries, publication and deletion",
  { skip: !envPath },
  async () => {
    const database = `storeapp_media_test_${randomUUID().replaceAll("-", "")}`
    Object.assign(process.env, parseEnv(readFileSync(envPath, "utf8")), {
      MONGODB_URI: "mongodb://localhost:27017/",
      MONGODB_DATABASE: database,
    })
    const { getAuthConfig } = await import(
      new URL("server/auth-config.ts", admin)
    )
    const { getMediaStorage } = await import(
      new URL("server/media-storage.ts", admin)
    )
    const { uploadMedia, removeMedia, mediaResponse } = await import(
      new URL("features/media/server.ts", admin)
    )
    const { mutateTheme } = await import(
      new URL("features/themes/mutations.ts", admin)
    )
    const { getDatabase } = await import("../packages/database/src/server.ts")
    const { mediaRecords } = await import("../packages/database/src/media.ts")
    const { getRegisteredTheme } =
      await import("../packages/themes/src/catalog.ts")
    const { client, db } = getDatabase(getAuthConfig().database)
    assert.equal(db.databaseName, database)
    const id = randomUUID()
    const canvas = getRegisteredTheme("canvas")
    const settings = canvas.defaultSettings
    let invalidations = 0
    const invalidate = async () => {
      invalidations++
    }
    function form(revision, theme, image) {
      const data = new FormData()
      data.set("theme", theme)
      data.set("revision", String(revision))
      if (image !== undefined) {
        for (const [key, value] of Object.entries(settings))
          data.set(`setting:${key}`, key === "artwork" ? image : String(value))
      }
      return data
    }
    const image = () => mediaResponse(id, true, new AbortController().signal)
    try {
      await db.collection("storePresentation").insertOne({
        _id: "store",
        activeTheme: "canvas",
        settings: { canvas: settings },
        revision: 0,
        revalidationPending: false,
      })
      assert.equal(
        await mutateTheme(
          db,
          "save",
          form(0, "canvas", `media:${id}`),
          invalidate
        ),
        "invalid"
      )
      const upload = () =>
        uploadMedia(id, "media-test-admin", "fixture.png", request())
      const collectionPrototype = Object.getPrototypeOf(mediaRecords(db))
      const originalUpdate = collectionPrototype.findOneAndUpdate
      collectionPrototype.findOneAndUpdate = function (
        filter,
        update,
        options
      ) {
        if (filter._id === id && update.$set?.state === "ready")
          throw new Error("simulated database failure after R2 write")
        return originalUpdate.call(this, filter, update, options)
      }
      try {
        await assert.rejects(upload, /simulated database failure/)
      } finally {
        collectionPrototype.findOneAndUpdate = originalUpdate
      }
      const pending = await mediaRecords(db).findOne({ _id: id })
      assert.equal(pending.state, "pending")
      const [interruptedKey] = pending.pendingKeys
      assert.ok((await getMediaStorage().head({ key: interruptedKey })).ok)
      assert.equal((await image()).status, 404)
      assert.equal(
        await mutateTheme(
          db,
          "save",
          form(0, "canvas", `media:${id}`),
          invalidate
        ),
        "invalid"
      )
      const results = await Promise.all([upload(), upload()])
      assert.ok(results.every(({ status }) => status === "ready"))
      assert.deepEqual(results[0], results[1])
      const record = await mediaRecords(db).findOne({ _id: id })
      assert.equal(record.state, "ready")
      assert.deepEqual(record.pendingKeys, [interruptedKey])
      assert.notEqual(record.key, interruptedKey)
      assert.equal((await image()).status, 404)
      assert.equal(
        await mutateTheme(
          db,
          "save",
          form(0, "canvas", `media:${id}`),
          invalidate
        ),
        "saved"
      )
      assert.equal(invalidations, 1)
      const response = await image()
      assert.equal(response.status, 200)
      assert.equal(response.headers.get("content-type"), "image/png")
      assert.equal(response.headers.get("cache-control"), "no-store")
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), png)
      assert.equal(await removeMedia(id), "inUse")
      assert.equal(
        await mutateTheme(db, "activate", form(1, "classic"), invalidate),
        "saved"
      )
      assert.equal((await image()).status, 404)
      assert.equal(await removeMedia(id), "inUse")
      assert.equal(
        await mutateTheme(db, "save", form(2, "canvas", ""), invalidate),
        "saved"
      )
      assert.equal(await removeMedia(id), "deleted")
      assert.equal(await removeMedia(id), "deleted")
      assert.equal((await upload()).status, "conflict")
      assert.equal(
        (await getMediaStorage().head({ key: record.key })).error?.code,
        "not-found"
      )
      assert.equal(
        (await getMediaStorage().head({ key: interruptedKey })).error?.code,
        "not-found"
      )
    } finally {
      try {
        const record = await mediaRecords(db).findOne({ _id: id })
        const keys = [record?.key, ...(record?.pendingKeys ?? [])].filter(
          Boolean
        )
        for (const key of keys)
          assert.equal((await getMediaStorage().delete({ key })).ok, true)
        await db.dropDatabase()
      } finally {
        await client.close()
      }
    }
  }
)
