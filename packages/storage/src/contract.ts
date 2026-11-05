/** Internal reference. The server maps a logical space to provider configuration. */
export type StorageObject = Readonly<{
  space: string
  key: string
}>

/** Provider facts; neither contentType nor etag proves that content is safe. */
export type StorageMetadata = Readonly<{
  byteLength: number
  contentType: string | null
  etag: string | null
}>

export type StorageFailure = Readonly<{
  code:
    | "not-found"
    | "invalid-input"
    | "access-denied"
    | "conflict"
    | "unavailable"
    | "aborted"
  /** A failed request does not necessarily prove a remote mutation did not commit. */
  outcome: "not-applied" | "unknown"
}>

export type StorageResult<T> =
  | Readonly<{ ok: true; value: T }>
  | Readonly<{ ok: false; error: StorageFailure }>

export type StorageRequestOptions = Readonly<{
  signal?: AbortSignal
}>

export type StorageWrite = Readonly<{
  object: StorageObject
  body: Uint8Array | ReadableStream<Uint8Array>
  byteLength: number
  contentType: string
}>

export type StorageRead = Readonly<{
  metadata: StorageMetadata
  /** Late transport failures reject the stream; callers must handle consumption. */
  body: ReadableStream<Uint8Array>
}>

/**
 * Server-side object operations. No provider implementation is shipped yet.
 * Authorization, media validation and publishing belong to the calling service.
 */
export interface ObjectStorage {
  /** Writes/replaces one object; callers own keys and safe retry decisions. */
  put(
    input: StorageWrite,
    options?: StorageRequestOptions
  ): Promise<StorageResult<StorageMetadata>>

  get(
    object: StorageObject,
    options?: StorageRequestOptions
  ): Promise<StorageResult<StorageRead>>

  head(
    object: StorageObject,
    options?: StorageRequestOptions
  ): Promise<StorageResult<StorageMetadata>>

  /** Success means the object is absent, including when it was already absent. */
  delete(
    object: StorageObject,
    options?: StorageRequestOptions
  ): Promise<StorageResult<void>>
}
