import "server-only"
import { Readable } from "node:stream"
import type { StorageFailure } from "./contract.ts"

export class InvalidWriteStream extends Error {
  constructor() {
    super("Storage input stream does not match the declared byte length")
  }
}

export class StorageReadError extends Error {
  readonly code: Extract<StorageFailure["code"], "aborted" | "unavailable">
  constructor(code: StorageReadError["code"]) {
    super(`Storage read failed: ${code}`)
    this.name = "StorageReadError"
    this.code = code
  }
}

/** Hold the last byte until EOF so a length mismatch cannot complete the upload. */
export async function* exactWriteChunks(
  body: ReadableStream<Uint8Array>,
  length: number,
  signal: AbortSignal,
  validated: () => void
) {
  const reader = body.getReader()
  const cancel = () => {
    void reader.cancel().catch(() => {})
  }
  signal.addEventListener("abort", cancel, { once: true })
  let seen = 0
  let last: Uint8Array | undefined
  let ended = false
  try {
    signal.throwIfAborted()
    while (true) {
      const { done, value } = await reader.read()
      signal.throwIfAborted()
      if (done) {
        ended = true
        break
      }
      if (!(value instanceof Uint8Array) || value.byteLength > length - seen)
        throw new InvalidWriteStream()
      if (!value.byteLength) continue
      seen += value.byteLength
      if (last) yield last
      // Retain a copy of the final byte, not the backing buffer of a whole chunk.
      last = Uint8Array.of(value[value.byteLength - 1]!)
      if (value.byteLength > 1) yield value.subarray(0, -1)
    }
    if (seen !== length) throw new InvalidWriteStream()
    validated()
    if (last) yield last
  } finally {
    signal.removeEventListener("abort", cancel)
    if (!ended) cancel()
    reader.releaseLock()
  }
}

export function readBody(
  source: Readable,
  length: number,
  signal: AbortSignal,
  caller?: AbortSignal
): ReadableStream<Uint8Array> {
  const iterator = source[Symbol.asyncIterator]()
  let remaining = length
  let closed = false
  const code = () => (caller?.aborted ? "aborted" : "unavailable")
  let onAbort: () => void
  let onError: () => void
  function stop() {
    if (closed) return
    closed = true
    signal.removeEventListener("abort", onAbort)
    source.off("error", onError)
    source.destroy()
  }
  return new ReadableStream<Uint8Array>(
    {
      start(controller) {
        onAbort = onError = () => {
          stop()
          controller.error(new StorageReadError(code()))
        }
        source.on("error", onError)
        if (signal.aborted) onAbort()
        else signal.addEventListener("abort", onAbort, { once: true })
      },
      async pull(controller) {
        try {
          const { done, value } = await iterator.next()
          if (closed) return
          if (done) {
            if (remaining !== 0) throw new StorageReadError("unavailable")
            stop()
            controller.close()
          } else {
            if (!(value instanceof Uint8Array) || value.byteLength > remaining)
              throw new StorageReadError("unavailable")
            remaining -= value.byteLength
            controller.enqueue(value)
          }
        } catch {
          if (closed) return
          stop()
          controller.error(new StorageReadError(code()))
        }
      },
      cancel: stop,
    },
    { highWaterMark: 0 }
  )
}
