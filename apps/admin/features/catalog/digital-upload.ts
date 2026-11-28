import "server-only"
import { randomUUID } from "node:crypto"
import { digitalObject } from "@workspace/commerce/catalog/items/digital-file"
import {
  digitalUploadLimit,
  getDigitalUploadStorage,
} from "@/server/digital-upload-config"

export class DigitalUploadError extends Error {
  constructor(
    readonly code: "invalidFile" | "tooLarge" | "storageUnavailable",
    readonly status: number
  ) {
    super(code)
  }
}
export async function uploadDigitalFile(
  name: string,
  size: number,
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal
) {
  const limit = digitalUploadLimit()
  if (!limit) throw new DigitalUploadError("storageUnavailable", 503)
  name = name.trim()
  if (
    !name ||
    name.length > 200 ||
    /[\p{Cc}\p{Cf}/\\]/u.test(name) ||
    !Number.isSafeInteger(size) ||
    size < 1
  )
    throw new DigitalUploadError("invalidFile", 400)
  if (size > limit) throw new DigitalUploadError("tooLarge", 413)
  const file = { id: randomUUID(), name, byteLength: size }
  const object = digitalObject(file.id)
  const bucket = getDigitalUploadStorage()
  const result = await bucket.put(
    { object, body, byteLength: size, contentType: "application/octet-stream" },
    { signal }
  )
  if (!result.ok) {
    if (result.error.outcome === "unknown") await bucket.delete(object)
    throw new DigitalUploadError("storageUnavailable", 503)
  }
  return { file, discard: () => bucket.delete(object) }
}
