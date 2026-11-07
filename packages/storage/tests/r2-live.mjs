import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { parseEnv } from "node:util"
import { createR2Storage } from "@workspace/storage/r2"

const file = process.argv[2] === "--" ? process.argv[3] : process.argv[2]
if (!file) throw new Error("Pass the path to the admin development env file.")
const { storage, close } = createR2Storage(
  parseEnv(await readFile(file, "utf8"))
)
const object = { key: `_storeapp-integration/${randomUUID()}.bin` }
const content = Uint8Array.of(0, 42, 127, 255)
const contentType = "application/octet-stream"

function success(result, operation) {
  if (!result.ok)
    throw new Error(
      `${operation}: ${result.error.code} (${result.error.outcome})`
    )
  return result.value
}

try {
  assert.equal((await storage.head(object)).error?.code, "not-found")
  try {
    success(
      await storage.put({
        object,
        body: new Blob([content]).stream(),
        byteLength: content.byteLength,
        contentType,
      }),
      "put"
    )
    const metadata = success(await storage.head(object), "head")
    assert.equal(metadata.byteLength, content.byteLength)
    assert.equal(metadata.contentType, contentType)
    const read = success(await storage.get(object), "get")
    assert.deepEqual(read.metadata, metadata)
    assert.deepEqual(
      new Uint8Array(await new Response(read.body).arrayBuffer()),
      content
    )
    assert.equal(
      (await storage.delete(object, { signal: AbortSignal.abort() })).error
        ?.code,
      "aborted"
    )
    success(await storage.delete(object), "delete")
    success(await storage.delete(object), "repeat delete")
    assert.equal((await storage.get(object)).error?.code, "not-found")
  } finally {
    if (!(await storage.delete(object)).ok) {
      console.error(`Cleanup could not be confirmed for test key ${object.key}.`)
      process.exitCode = 1
    }
  }
  if (!process.exitCode) console.log("Verified R2 object operations.")
} finally {
  close()
}
