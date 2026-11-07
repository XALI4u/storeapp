import assert from "node:assert/strict"
import { once } from "node:events"
import { createServer } from "node:http"
import test from "node:test"
import { createR2Adapter, createR2Client } from "../src/r2-adapter.ts"
import { readR2Config, StorageReadError } from "../src/r2.ts"

const env = {
  R2_ENDPOINT: `https://${"a".repeat(32)}.eu.r2.cloudflarestorage.com`,
  R2_ACCESS_KEY_ID: "local-test-key",
  R2_SECRET_ACCESS_KEY: "local-test-secret",
  R2_BUCKET: "storage-test",
  R2_OPERATION_TIMEOUT_MS: "2500",
}

test("configuration requires a bucket and rejects foreign endpoints", () => {
  const config = readR2Config(env)
  assert.equal(config.bucket, env.R2_BUCKET)
  assert.equal(config.timeoutMs, 2500)
  for (const overrides of [
    { R2_ENDPOINT: "https://example.test" },
    { R2_ENDPOINT: env.R2_ENDPOINT + "?x=secret" },
    { R2_BUCKET: "" },
    { R2_BUCKET: "invalid/bucket" },
    { R2_OPERATION_TIMEOUT_MS: "2147483648" },
    { R2_ACCESS_KEY_ID: "" },
  ])
    assert.throws(
      () => readR2Config({ ...env, ...overrides }),
      /^Error: Invalid R2 configuration:/
    )
})

async function fixture(t, timeoutMs = 2500) {
  const objects = new Map()
  const requests = []
  const server = createServer(async (req, res) => {
    const key = decodeURIComponent(req.url.split("?")[0])
    const method = req.method
    requests.push({ key, method, headers: req.headers })
    if (key.endsWith("/denied")) {
      res
        .writeHead(403)
        .end(
          "<Error><Code>AccessDenied</Code><Message>provider details</Message></Error>"
        )
      return
    }
    if (key.endsWith("/conflict")) {
      res.writeHead(409).end("<Error><Code>Conflict</Code></Error>")
      return
    }
    if (key.endsWith("/missing-bucket")) {
      res.writeHead(404).end("<Error><Code>NoSuchBucket</Code></Error>")
      return
    }
    if (key.endsWith("/stall")) return
    if (key.endsWith("/stall-read")) {
      res.writeHead(200, { "content-length": 4 })
      res.flushHeaders()
      return
    }
    if (method === "PUT") {
      const chunks = []
      try {
        for await (const chunk of req) chunks.push(chunk)
      } catch {
        return
      }
      objects.set(key, {
        body: Buffer.concat(chunks),
        contentType: req.headers["content-type"],
      })
      if (key.endsWith("/lost-response")) {
        res.destroy()
        return
      }
      res.writeHead(200, { etag: '"fixture-etag"' }).end()
      return
    }
    if (method === "DELETE") {
      objects.delete(key)
      res.writeHead(204).end()
      return
    }
    const stored = objects.get(key)
    if (!stored) {
      res.writeHead(404).end("<Error><Code>NoSuchKey</Code></Error>")
      return
    }
    res
      .writeHead(200, {
        "content-length": stored.body.length,
        "content-type": stored.contentType,
        etag: '"fixture-etag"',
      })
      .end(method === "GET" ? stored.body : undefined)
  })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const config = {
    ...readR2Config(env),
    timeoutMs,
    endpoint: `http://127.0.0.1:${server.address().port}`,
  }
  const client = createR2Client(config)
  t.after(async () => {
    client.destroy()
    server.closeAllConnections()
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
  })
  return { storage: createR2Adapter(client, config), objects, requests, server }
}

const object = (key) => ({ key })
const bytes = (...values) => Uint8Array.from(values)
const stream = (...chunks) =>
  new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    },
  })
const write = (object, body, byteLength) => ({
  object,
  body,
  byteLength,
  contentType: "application/octet-stream",
})
const failed = (code, outcome = "not-applied") => ({
  ok: false,
  error: { code, outcome },
})

test("real SDK signs PUT, GET, HEAD and DELETE and preserves bytes in the configured bucket", async (t) => {
  const { storage, requests } = await fixture(t)
  const asset = object("assets/صورة%2F")
  const otherAsset = object("assets/other")
  const content = bytes(0, 127, 255)
  assert.deepEqual(
    await storage.put(
      write(
        asset,
        stream(content.subarray(0, 1), bytes(), content.subarray(1)),
        3
      )
    ),
    {
      ok: true,
      value: {
        byteLength: 3,
        contentType: "application/octet-stream",
        etag: '"fixture-etag"',
      },
    }
  )
  assert.match(requests[0].headers.authorization, /^AWS4-HMAC-SHA256 /)
  assert.equal(requests[0].headers["content-length"], "3")
  assert.equal(requests[0].headers["content-encoding"], undefined)
  assert.equal(requests[0].key, `/${env.R2_BUCKET}/${asset.key}`)
  assert.deepEqual(await storage.head(otherAsset), failed("not-found"))
  assert.equal((await storage.put(write(otherAsset, bytes(42), 1))).ok, true)
  const result = await storage.get(asset)
  assert.equal(result.ok, true)
  assert.deepEqual(
    bytes(
      ...new Uint8Array(await new Response(result.value.body).arrayBuffer())
    ),
    content
  )
  assert.deepEqual(await storage.head(asset), {
    ok: true,
    value: result.value.metadata,
  })
  assert.equal((await storage.delete(asset)).ok, true)
  assert.equal((await storage.delete(asset)).ok, true)
  assert.deepEqual(await storage.get(asset), failed("not-found"))
  assert.equal((await storage.head(otherAsset)).ok, true)
})

test("invalid keys, lengths and invalid streams cannot complete a write", async (t) => {
  const { storage, objects, requests } = await fixture(t)
  assert.deepEqual(
    await storage.put(write(object("invalid"), bytes(0), 2)),
    failed("invalid-input")
  )
  assert.deepEqual(
    await storage.head(object("../../x")),
    failed("invalid-input")
  )
  assert.deepEqual(
    await storage.head(object("")),
    failed("invalid-input")
  )
  assert.deepEqual(
    await storage.put(write(object("empty-invalid"), stream(bytes(1)), 0)),
    failed("invalid-input")
  )
  assert.equal(requests.length, 0)
  assert.equal(
    (await storage.put(write(object("empty"), stream(), 0))).ok,
    true
  )
  for (const [key, input] of [
    ["short", stream(bytes(1, 2))],
    ["long", stream(bytes(1, 2, 3), bytes(4))],
  ]) {
    assert.deepEqual(
      await storage.put(write(object(key), input, 3)),
      failed("invalid-input", "unknown")
    )
    assert.equal(objects.has(`/${env.R2_BUCKET}/${key}`), false)
  }
})

test("errors are sanitized and a mutation is not retried after a lost response", async (t) => {
  const { storage, objects, requests } = await fixture(t)
  assert.deepEqual(await storage.get(object("denied")), failed("access-denied"))
  assert.deepEqual(
    await storage.put(write(object("conflict"), bytes(1), 1)),
    failed("conflict")
  )
  assert.deepEqual(
    await storage.delete(object("missing-bucket")),
    failed("unavailable")
  )
  assert.deepEqual(
    await storage.put(write(object("lost-response"), bytes(1), 1)),
    failed("unavailable", "unknown")
  )
  assert.ok(objects.has(`/${env.R2_BUCKET}/lost-response`))
  assert.equal(
    requests.filter((request) => request.key.endsWith("/lost-response")).length,
    1
  )
})

test("abort before dispatch is definite, and the deadline continues after GET headers", async (t) => {
  const { storage, requests } = await fixture(t, 400)
  assert.deepEqual(
    await storage.delete(object("stall"), { signal: AbortSignal.abort() }),
    failed("aborted")
  )
  assert.equal(requests.length, 0)
  assert.deepEqual(
    await storage.delete(object("stall")),
    failed("unavailable", "unknown")
  )
  const deadlineRead = await storage.get(object("stall-read"))
  assert.equal(deadlineRead.ok, true)
  await assert.rejects(
    deadlineRead.value.body.getReader().read(),
    (error) => error instanceof StorageReadError && error.code === "unavailable"
  )
  const caller = new AbortController()
  const cancelledRead = await storage.get(object("stall-read"), {
    signal: caller.signal,
  })
  assert.equal(cancelledRead.ok, true)
  caller.abort(new Error("private cancellation details"))
  await assert.rejects(
    cancelledRead.value.body.getReader().read(),
    (error) => error instanceof StorageReadError && error.code === "aborted"
  )
})

test("cancelling an in-flight upload cancels the producer and preserves an unknown outcome", async (t) => {
  const { storage, server, objects } = await fixture(t)
  const caller = new AbortController()
  let cancelled = false
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes(1, 2))
    },
    cancel() {
      cancelled = true
    },
  })
  const dispatched = once(server, "request")
  const result = storage.put(write(object("cancelled-write"), body, 4), {
    signal: caller.signal,
  })
  await dispatched
  caller.abort()
  assert.deepEqual(await result, failed("aborted", "unknown"))
  assert.equal(cancelled, true)
  assert.equal(objects.has(`/${env.R2_BUCKET}/cancelled-write`), false)
})
