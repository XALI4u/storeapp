import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { MongoClient } from "mongodb"
import {
  createInventoryOperations,
  initializeInventory,
} from "../src/inventory/server.ts"

const uri = process.env.MONGODB_TEST_URI
const live = { skip: !uri && "MONGODB_TEST_URI required" }
const now = new Date("2026-11-09T10:00:00Z")
const deadline = new Date("2026-11-09T10:15:00Z")
const simple = { itemId: "product", variantId: null }
const variant = { itemId: "product", variantId: "variant" }
const line = (subject, quantity = 1) => ({ subject, quantity })

async function fixture(run) {
  assert.ok(
    uri && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(uri).hostname)
  )
  const client = new MongoClient(uri)
  const db = client.db(`inventory_test_${randomUUID().replaceAll("-", "")}`)
  try {
    await client.connect()
    await initializeInventory(db)
    await initializeInventory(db)
    const inventory = createInventoryOperations(db)
    const transaction = (work) =>
      client.withSession((session) =>
        session.withTransaction(() => work(session))
      )
    await run(inventory, transaction)
  } finally {
    try {
      await db.dropDatabase()
    } finally {
      await client.close()
    }
  }
}

test("only one attempt can reserve the last piece", live, () =>
  fixture(async (inventory, transaction) => {
    await inventory.setOnHand(simple, 1, null)
    const attempts = await Promise.allSettled(
      ["first", "second"].map((id) =>
        transaction((session) =>
          inventory.reserve(session, id, [line(simple)], deadline, now)
        )
      )
    )
    assert.equal(
      attempts.filter(({ status }) => status === "fulfilled").length,
      1
    )
    assert.equal(
      attempts.find(({ status }) => status === "rejected").reason.code,
      "unavailable"
    )
    assert.equal((await inventory.readStock(simple)).reserved, 1)
  })
)

test("an unavailable line rolls back earlier stock writes", live, () =>
  fixture(async (inventory, transaction) => {
    await inventory.setOnHand(simple, 1, null)
    await assert.rejects(
      transaction((session) =>
        inventory.reserve(
          session,
          "mixed",
          [line(simple), line({ itemId: "z-unavailable", variantId: null })],
          deadline,
          now
        )
      ),
      { code: "unavailable" }
    )
    assert.equal((await inventory.readStock(simple)).reserved, 0)
    assert.deepEqual(await inventory.dueReservations(deadline, 10), [])
  })
)

test(
  "retry matches canonical quantities and paid consumption is idempotent",
  live,
  () =>
    fixture(async (inventory, transaction) => {
      await inventory.setOnHand(simple, 4, null)
      await inventory.setOnHand(variant, 2, null)
      const hold = (lines) =>
        transaction((session) =>
          inventory.reserve(session, "payment", lines, deadline, now)
        )
      const pay = () =>
        transaction((session) =>
          inventory.settle(session, "payment", "paid", now)
        )
      await assert.rejects(
        hold([line(simple, Number.MAX_SAFE_INTEGER), line(simple)]),
        { code: "invalid" }
      )
      assert.equal(
        await hold([line(simple), line(variant), line(simple)]),
        "held"
      )
      assert.equal(await hold([line(variant), line(simple, 2)]), "held")
      await assert.rejects(hold([line(simple, 3), line(variant)]), {
        code: "conflict",
      })
      const stock = await inventory.readStock(simple)
      assert.equal(stock.reserved, 2)
      await assert.rejects(inventory.setOnHand(simple, 1, stock.revision), {
        code: "conflict",
      })
      assert.equal(await pay(), "consumed")
      assert.equal(await pay(), "consumed")
      assert.equal((await inventory.readStock(simple)).onHand, 2)
      assert.equal((await inventory.readStock(variant)).onHand, 1)
      assert.equal((await inventory.readStock(simple)).reserved, 0)
    })
)

test(
  "failed or expired payment releases a hold without consuming stock",
  live,
  () =>
    fixture(async (inventory, transaction) => {
      await inventory.setOnHand(simple, 2, null)
      const settle = (id, outcome, time) =>
        transaction((session) => inventory.settle(session, id, outcome, time))
      for (const id of ["failed", "timeout"])
        await transaction((session) =>
          inventory.reserve(session, id, [line(simple)], deadline, now)
        )

      await assert.rejects(settle("timeout", "expired", now), {
        code: "conflict",
      })
      assert.equal(await settle("failed", "failed", now), "released")
      assert.equal(await settle("failed", "failed", now), "released")
      assert.deepEqual(await inventory.dueReservations(now, 1), [])
      assert.deepEqual(await inventory.dueReservations(deadline, 1), [
        "timeout",
      ])
      await assert.rejects(settle("timeout", "paid", deadline), {
        code: "expired",
      })
      assert.equal(await settle("timeout", "expired", deadline), "released")
      await assert.rejects(settle("timeout", "paid", deadline), {
        code: "conflict",
      })
      assert.deepEqual(await inventory.dueReservations(deadline, 10), [])
      const stock = await inventory.readStock(simple)
      assert.equal(stock.onHand, 2)
      assert.equal(stock.reserved, 0)
    })
)
