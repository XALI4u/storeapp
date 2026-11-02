import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import {
  mkdtemp,
  mkdir,
  writeFile,
  readdir,
  readFile,
  rm,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { issueProductionSetup } from "../scripts/production-setup.mjs"
import { MongoClient } from "mongodb"
import {
  INSTALLATION_COLLECTION,
  INSTALLATION_KEY,
} from "../src/setup/schema.ts"

test("production operator requires a separate private environment file", async () => {
  const workspace = await mkdtemp(
    path.join(tmpdir(), "storeapp-production-setup-")
  )
  try {
    await assert.rejects(
      issueProductionSetup("apps/admin/.env.local", workspace),
      /must be inside/
    )
    await mkdir(path.join(workspace, ".local"))
    await writeFile(
      path.join(workspace, ".local/production.env"),
      "NODE_ENV=development\n"
    )
    await assert.rejects(
      issueProductionSetup(".local/production.env", workspace),
      /must not select development/
    )
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
})

test(
  "production operator issues one private link without an account and respects permanent closure",
  {
    skip: !process.env.MONGODB_TEST_URI && "MONGODB_TEST_URI is not configured",
  },
  async () => {
    const workspace = await mkdtemp(
      path.join(tmpdir(), "storeapp-production-setup-")
    )
    const name = `storeapp_setup_test_${randomUUID().replaceAll("-", "")}`
    const env = {
      NODE_ENV: "production",
      ADMIN_URL: "https://admin.example.test",
      MONGODB_URI: process.env.MONGODB_TEST_URI,
      MONGODB_DATABASE: name,
      AUTH_SECRET: randomUUID() + randomUUID(),
      AUTH_TRUSTED_IP_HEADER: "",
      MONGODB_TEST_URI: "",
      AUTH_SESSION_EXPIRES_IN_SECONDS: "86400",
      AUTH_SESSION_UPDATE_AGE_SECONDS: "3600",
      AUTH_PASSWORD_MIN_LENGTH: "12",
      AUTH_PASSWORD_MAX_LENGTH: "128",
      AUTH_RATE_LIMIT_WINDOW_SECONDS: "60",
      AUTH_RATE_LIMIT_MAX_REQUESTS: "60",
      AUTH_SIGN_IN_WINDOW_SECONDS: "60",
      AUTH_SIGN_IN_MAX_REQUESTS: "5",
      SETUP_TOKEN_TTL_SECONDS: "300",
      SETUP_SESSION_TTL_SECONDS: "120",
      SETUP_RATE_LIMIT_WINDOW_SECONDS: "60",
      SETUP_RATE_LIMIT_MAX_REQUESTS: "100",
    }
    const client = new MongoClient(env.MONGODB_URI)
    const db = client.db(name)
    try {
      await mkdir(path.join(workspace, ".local"))
      await writeFile(
        path.join(workspace, ".local/production.env"),
        Object.entries(env)
          .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
          .join("\n")
      )
      const result = await issueProductionSetup(
        ".local/production.env",
        workspace
      )
      const text = await readFile(result.output, "utf8")
      assert.match(
        text,
        /https:\/\/admin\.example\.test\/setup#token=[A-Za-z0-9_-]{43}/
      )
      assert.equal(await db.collection("user").countDocuments(), 0)
      const installation = await db
        .collection(INSTALLATION_COLLECTION)
        .findOne({ key: INSTALLATION_KEY })
      assert.equal(installation.status, "pending")
      assert.ok(
        !JSON.stringify(installation).includes(
          text.match(/#token=([A-Za-z0-9_-]+)/)[1]
        )
      )
      await assert.rejects(
        issueProductionSetup(".local/production.env", workspace),
        /ACTIVE_LINK/
      )
      assert.equal((await readdir(path.dirname(result.output))).length, 1)
      assert.equal(await readFile(result.output, "utf8"), text)
      await db
        .collection(INSTALLATION_COLLECTION)
        .updateOne({ key: INSTALLATION_KEY }, { $set: { status: "complete" } })
      await assert.rejects(
        issueProductionSetup(".local/production.env", workspace),
        /CLOSED/
      )
      assert.equal((await readdir(path.dirname(result.output))).length, 1)
    } finally {
      await db.dropDatabase()
      await client.close()
      await rm(workspace, { recursive: true, force: true })
    }
  }
)
