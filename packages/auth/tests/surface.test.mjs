import assert from "node:assert/strict"
import test, { after } from "node:test"
import { createAdminAuth } from "../src/server.ts"
import { getDatabase } from "@workspace/database/server"

const config = {
  origin: "http://localhost:3001",
  secret: "isolated-test-secret-not-for-production",
  cookiePrefix: "surface-test-admin",
  database: {
    uri: "mongodb://localhost:27017",
    name: "surface_test",
    options: { serverSelectionTimeoutMS: 100 },
  },
  session: { expiresIn: 86400, updateAge: 3600 },
  password: { minLength: 12, maxLength: 128 },
  rateLimit: { window: 60, max: 60, signInWindow: 60, signInMax: 5 },
}
const { auth } = createAdminAuth(config)
after(async () => {
  await getDatabase(config.database).client.close()
})

test("public registration and unrelated account operations are not exposed", async () => {
  for (const path of [
    "sign-up/email",
    "update-user",
    "change-password",
    "delete-user",
  ]) {
    const response = await auth.handler(
      new Request(`http://localhost:3001/api/auth/${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "http://localhost:3001",
        },
        body: JSON.stringify({
          email: "fixture@example.test",
          password: "test-password-only",
          role: "owner",
        }),
      })
    )
    assert.equal(response.status, 404, path)
  }
})

test("an absent session is anonymous without any database connection", async () => {
  const response = await auth.handler(
    new Request("http://localhost:3001/api/auth/get-session")
  )
  assert.equal(response.status, 200)
  assert.equal(await response.json(), null)
})

test("cross-origin sign-in is rejected before touching the database", async () => {
  const response = await auth.handler(
    new Request("http://localhost:3001/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://untrusted.example.test",
      },
      body: JSON.stringify({
        email: "fixture@example.test",
        password: "test-password-only",
      }),
    })
  )
  assert.equal(response.status, 403)
})
