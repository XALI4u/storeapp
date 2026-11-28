import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { createItemService } from "@workspace/commerce/catalog/items/server"
import { initializeItems } from "@workspace/commerce/catalog/items/initialize"
import { getDatabase } from "@workspace/database/server"
import { MongoClient } from "mongodb"
import {
  readProductParcels,
  readShippingSettings,
  saveProductParcel,
  saveShippingSettings,
} from "../src/settings.ts"

const uri = process.env.MONGODB_TEST_URI

function form(values) {
  const data = new FormData()
  for (const [key, value] of Object.entries(values)) data.set(key, value)
  return data
}

test(
  "shipping origin, OTO connection and packing data are saved independently",
  { skip: !uri && "MONGODB_TEST_URI required" },
  async () => {
    const client = new MongoClient(uri)
    const db = client.db(`shipping_test_${randomUUID().replaceAll("-", "")}`)
    try {
      const origin = form({
        country: "SA",
        city: "Riyadh",
        street: "Test street",
        postalCode: "12221",
      })
      await saveShippingSettings(db, 0, "origin", origin)
      const initial = await readShippingSettings(db)
      assert.equal(initial.settings.origin.city, "Riyadh")
      assert.equal(initial.settings.providers, undefined)

      const provider = form({
        otoEnabled: "on",
        accountCurrency: "SAR",
        volumetricDivisor: "5000",
        timeoutMs: "3000",
        quoteValiditySeconds: "300",
      })
      await saveShippingSettings(db, initial.revision, "oto", provider)
      assert.deepEqual(
        (await readShippingSettings(db)).settings.origin,
        initial.settings.origin
      )
      await assert.rejects(
        saveShippingSettings(db, initial.revision, "origin", origin),
        { code: "conflict" }
      )
      assert.equal(
        (await readShippingSettings(db)).settings.providers.oto.enabled,
        true
      )

      await saveProductParcel(
        db,
        "product",
        form({
          weightGrams: "1500",
          lengthMm: "200",
          widthMm: "300",
          heightMm: "300",
        })
      )
      await assert.rejects(
        saveProductParcel(db, "product", form({ weightGrams: "0" })),
        { code: "invalid" }
      )
      const result = await readProductParcels(db, ["product", "missing"])
      assert.equal(result.get("product").weightGrams, 1500)
      assert.equal(result.has("missing"), false)
    } finally {
      try {
        await db.dropDatabase()
      } finally {
        await client.close()
      }
    }
  }
)

test(
  "physical product creation saves its parcel atomically",
  { skip: !uri },
  async () => {
    assert.ok(
      ["localhost", "127.0.0.1", "[::1]"].includes(new URL(uri).hostname)
    )
    const database = {
      uri,
      name: "shipping_test_" + randomUUID().replaceAll("-", ""),
    }
    const { client, db } = getDatabase(database)
    try {
      await db
        .collection("storeInstallation")
        .insertOne({ key: "store", status: "complete", defaultLocale: "en" })
      await initializeItems(db, ["en"])
      const service = createItemService({
        database: { uri, name: db.databaseName },
        locales: ["en"],
        authorize: async () => "actor",
      })
      for (const mode of ["ready", "made-to-order"]) {
        const input = {
          editorMode: mode,
          status: "draft",
          imageId: null,
          translations: {
            en: {
              name: mode,
              slug: mode,
              description: "",
              imageAlt: "",
              seoTitle: "",
              seoDescription: "",
            },
          },
        }
        let failedId
        await assert.rejects(
          service.save(null, null, input, (database, id, session) => {
            failedId = id
            return saveProductParcel(
              database,
              id,
              form({ weightGrams: "10" }),
              session
            )
          }),
          { code: "invalid" }
        )
        assert.equal(await service.get(failedId), null)
        const data = form({
          weightGrams: "10",
          lengthMm: "20",
          widthMm: "30",
          heightMm: "40",
        })
        const item = await service.save(
          null,
          null,
          input,
          (database, id, session) =>
            saveProductParcel(database, id, data, session)
        )
        assert.deepEqual(
          (await readProductParcels(db, [item.id])).get(item.id),
          { weightGrams: 10, lengthMm: 20, widthMm: 30, heightMm: 40 }
        )
      }
    } finally {
      await db.dropDatabase()
      await client.close()
    }
  }
)
