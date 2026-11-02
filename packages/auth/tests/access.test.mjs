import assert from "node:assert/strict"
import test from "node:test"
import { ADMIN_ACCESS, resolveAdminAccess } from "../src/access.ts"

test("unauthenticated callers do not query grants", async () => {
  assert.deepEqual(
    await resolveAdminAccess(null, () => {
      throw new Error("Must not query")
    }),
    { status: "unauthenticated" }
  )
})

test("granting and revoking access is observed without a new session", async () => {
  let capabilities = []
  let disabled = false
  const readGrant = async (id) => ({ userId: id, capabilities, disabled })
  assert.deepEqual(await resolveAdminAccess("user", readGrant), {
    status: "forbidden",
  })
  capabilities = [ADMIN_ACCESS]
  assert.deepEqual(await resolveAdminAccess("user", readGrant), {
    status: "authorized",
    userId: "user",
  })
  disabled = true
  assert.deepEqual(await resolveAdminAccess("user", readGrant), {
    status: "forbidden",
  })
  disabled = false
  capabilities = []
  assert.deepEqual(await resolveAdminAccess("user", readGrant), {
    status: "forbidden",
  })
})

test("missing grants fail closed and storage failures propagate", async () => {
  assert.deepEqual(await resolveAdminAccess("user", async () => null), {
    status: "forbidden",
  })
  await assert.rejects(
    resolveAdminAccess("user", async () => {
      throw new Error("Storage unavailable")
    })
  )
})
