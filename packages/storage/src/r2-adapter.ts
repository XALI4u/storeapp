import "server-only"
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"
import { Readable } from "node:stream"
import { InvalidWriteStream, exactWriteChunks, readBody } from "./r2-streams.ts"
import type { R2Config } from "./r2-config.ts"
import type {
  ObjectStorage,
  StorageFailure,
  StorageMetadata,
  StorageObject,
  StorageResult,
} from "./contract.ts"

export function createR2Client(
  config: Pick<R2Config, "endpoint" | "credentials">
) {
  return new S3Client({
    endpoint: config.endpoint,
    region: "auto",
    credentials: config.credentials,
    forcePathStyle: true,
    // No replay of consumed streams or mutations with an unknown outcome.
    maxAttempts: 1,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  })
}

const ok = <T>(value: T) => ({ ok: true as const, value })
function fail(
  code: StorageFailure["code"],
  outcome: StorageFailure["outcome"] = "not-applied"
) {
  return { ok: false as const, error: { code, outcome } }
}

function transportFailure(
  error: unknown,
  caller: AbortSignal | undefined,
  signal: AbortSignal,
  mutation: boolean
) {
  const outcome = mutation ? "unknown" : "not-applied"
  if (caller?.aborted) return fail("aborted", outcome)
  if (error instanceof InvalidWriteStream) return fail("invalid-input", outcome)
  if (signal.aborted) return fail("unavailable", outcome)
  if (error && typeof error === "object") {
    const { name, $metadata } = error as {
      name?: string
      $metadata?: { httpStatusCode?: number }
    }
    const status = $metadata?.httpStatusCode
    if (name === "NoSuchBucket") return fail("unavailable")
    if (status === 404 || name === "NoSuchKey") return fail("not-found")
    if (status === 401 || status === 403) return fail("access-denied")
    if (status === 409 || status === 412) return fail("conflict")
    if (status === 400 || status === 413 || status === 422)
      return fail("invalid-input")
  }
  return fail("unavailable", outcome)
}

function metadata(output: {
  ContentLength?: number
  ContentType?: string
  ETag?: string
}): StorageMetadata {
  if (!Number.isSafeInteger(output.ContentLength) || output.ContentLength! < 0)
    throw new Error("INVALID_STORAGE_LENGTH")
  return {
    byteLength: output.ContentLength!,
    contentType: output.ContentType ?? null,
    etag: output.ETag ?? null,
  }
}

// The public factory owns SDK configuration. Tests can exercise this adapter over a local S3 wire server.
export function createR2Adapter(
  client: S3Client,
  config: Pick<R2Config, "bucket" | "timeoutMs">
): ObjectStorage {
  function address(object: StorageObject) {
    const key = object?.key
    if (
      typeof key !== "string" ||
      /[\x00-\x1f\x7f\\]/.test(key) ||
      key
        .split("/")
        .some((segment) => !segment || segment === "." || segment === "..")
    )
      return null
    const bytes = Buffer.from(key, "utf8")
    if (bytes.length > 1024 || bytes.toString("utf8") !== key) return null
    return { Bucket: config.bucket, Key: key }
  }
  function deadline(caller?: AbortSignal, stop?: AbortSignal) {
    return AbortSignal.any([
      AbortSignal.timeout(config.timeoutMs),
      ...(caller ? [caller] : []),
      ...(stop ? [stop] : []),
    ])
  }
  async function read<T>(
    object: StorageObject,
    caller: AbortSignal | undefined,
    run: (
      input: NonNullable<ReturnType<typeof address>>,
      signal: AbortSignal
    ) => Promise<T>
  ): Promise<StorageResult<T>> {
    if (caller?.aborted) return fail("aborted")
    const input = address(object)
    if (!input) return fail("invalid-input")
    const signal = deadline(caller)
    try {
      return ok(await run(input, signal))
    } catch (error) {
      return transportFailure(error, caller, signal, false)
    }
  }

  return {
    async put(write, options) {
      const caller = options?.signal
      if (caller?.aborted) return fail("aborted")
      const input = address(write.object)
      const { byteLength, contentType, body } = write
      if (
        !input ||
        !Number.isSafeInteger(byteLength) ||
        byteLength < 0 ||
        typeof contentType !== "string" ||
        !/^[\x21-\x7e]+\/[\x21-\x7e]+(?:[\x20-\x7e]*)$/.test(contentType)
      )
        return fail("invalid-input")
      const buffered = body instanceof Uint8Array
      if (
        buffered
          ? body.byteLength !== byteLength
          : !(body instanceof ReadableStream) || body.locked
      )
        return fail("invalid-input")
      const stop = new AbortController()
      const signal = deadline(caller, stop.signal)
      let stream: Readable | undefined
      let dispatched = false
      let validated = buffered
      let invalid = false
      try {
        let payload: Uint8Array | Readable
        if (buffered) payload = body
        else {
          const chunks = exactWriteChunks(body, byteLength, signal, () => {
            validated = true
          })
          if (byteLength === 0) {
            // An empty HTTP payload has no final byte to defer until validation.
            await chunks.next()
            payload = new Uint8Array()
          } else {
            stream = Readable.from(chunks, { objectMode: false })
            stream.on("error", (error) => {
              invalid = error instanceof InvalidWriteStream
              stop.abort()
            })
            payload = stream
          }
        }
        signal.throwIfAborted()
        dispatched = true
        const result = await client.send(
          new PutObjectCommand({
            ...input,
            Body: payload,
            ContentLength: byteLength,
            ContentType: contentType,
          }),
          { abortSignal: signal }
        )
        if (!validated) return fail("unavailable", "unknown")
        return ok({ byteLength, contentType, etag: result.ETag ?? null })
      } catch (error) {
        return transportFailure(
          invalid ? new InvalidWriteStream() : error,
          caller,
          signal,
          dispatched
        )
      } finally {
        stop.abort()
        stream?.destroy()
      }
    },
    head(object, options) {
      return read(object, options?.signal, async (input, signal) =>
        metadata(
          await client.send(new HeadObjectCommand(input), {
            abortSignal: signal,
          })
        )
      )
    },
    get(object, options) {
      return read(object, options?.signal, async (input, signal) => {
        const output = await client.send(new GetObjectCommand(input), {
          abortSignal: signal,
        })
        if (!(output.Body instanceof Readable))
          throw new Error("INVALID_STORAGE_BODY")
        try {
          signal.throwIfAborted()
          const facts = metadata(output)
          return {
            metadata: facts,
            body: readBody(
              output.Body,
              facts.byteLength,
              signal,
              options?.signal
            ),
          }
        } catch (error) {
          output.Body.destroy()
          throw error
        }
      })
    },
    async delete(object, options) {
      const caller = options?.signal
      if (caller?.aborted) return fail("aborted")
      const input = address(object)
      if (!input) return fail("invalid-input")
      const signal = deadline(caller)
      try {
        await client.send(new DeleteObjectCommand(input), {
          abortSignal: signal,
        })
        return ok(undefined)
      } catch (error) {
        if (
          !signal.aborted &&
          error &&
          typeof error === "object" &&
          "name" in error &&
          error.name === "NoSuchKey"
        )
          return ok(undefined)
        return transportFailure(error, caller, signal, true)
      }
    },
  }
}
