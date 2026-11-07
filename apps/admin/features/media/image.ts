import "server-only"
import sharp from "sharp"
import { imagePolicy } from "./policy"

export class ImageUploadError extends Error {
  readonly code: "invalid" | "tooLarge"
  constructor(code: "invalid" | "tooLarge") {
    super(code)
    this.code = code
  }
}

async function readUpload(request: Request) {
  const length = request.headers.get("content-length")
  if (length !== null && Number(length) > imagePolicy.maxBytes)
    throw new ImageUploadError("tooLarge")
  const reader = request.body?.getReader()
  if (!reader) throw new ImageUploadError("invalid")
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > imagePolicy.maxBytes) {
        await reader.cancel().catch(() => undefined)
        throw new ImageUploadError("tooLarge")
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  return Buffer.concat(chunks, total)
}

function staticFormat(body: Buffer) {
  if (body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) return "jpeg"
  if (
    body.toString("ascii", 0, 4) === "RIFF" &&
    body.toString("ascii", 8, 12) === "WEBP"
  )
    return "webp"
  if (!body.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")))
    return null
  // Some PNG decoders only expose the first frame of an APNG.
  for (let offset = 8; offset + 12 <= body.length;) {
    const type = body.toString("ascii", offset + 4, offset + 8)
    if (type === "acTL" || type === "fcTL" || type === "fdAT") return null
    if (type === "IEND") return "png"
    offset += 12 + body.readUInt32BE(offset)
  }
  return null
}

export async function validateImage(request: Request) {
  const body = await readUpload(request)
  const format = staticFormat(body)
  if (!format) throw new ImageUploadError("invalid")
  const contentType = imagePolicy.contentTypes[format]
  const declared = request.headers.get("content-type")
  if (
    declared &&
    declared !== "application/octet-stream" &&
    declared !== contentType
  )
    throw new ImageUploadError("invalid")
  try {
    const image = sharp(body, {
      failOn: "warning",
      limitInputPixels: imagePolicy.maxDimension ** 2,
    })
    const { format: decoded, autoOrient, pages } = await image.metadata()
    if (decoded !== format || (pages ?? 1) !== 1 || !autoOrient)
      throw new ImageUploadError("invalid")
    const { width, height } = autoOrient
    if (Math.max(width, height) > imagePolicy.maxDimension)
      throw new ImageUploadError("tooLarge")
    // Stats force decoding while preserving the original uploaded bytes.
    await image.stats()
    return { body, byteLength: body.byteLength, contentType, width, height }
  } catch (error) {
    if (error instanceof ImageUploadError) throw error
    throw new ImageUploadError("invalid")
  }
}
