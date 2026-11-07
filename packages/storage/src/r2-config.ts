import "server-only"

export type R2Config = Readonly<{
  endpoint: string
  credentials: Readonly<{ accessKeyId: string; secretAccessKey: string }>
  bucket: string
  timeoutMs: number
}>

type Environment = Readonly<Record<string, string | undefined>>

export function readR2Config(env: Environment): R2Config {
  function invalid(field: string): never {
    throw new Error(`Invalid R2 configuration: ${field}`)
  }
  function required(field: string) {
    const value = env[field]
    if (!value || /\s/.test(value)) invalid(field)
    return value
  }

  const endpoint = required("R2_ENDPOINT")
  // Accept only the account's S3 API host and documented jurisdictions.
  if (
    !/^https:\/\/[0-9a-f]{32}(?:\.(?:eu|us|fedramp))?\.r2\.cloudflarestorage\.com\/?$/.test(
      endpoint
    )
  )
    invalid("R2_ENDPOINT")
  const bucket = required("R2_BUCKET")
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) invalid("R2_BUCKET")
  const timeout = required("R2_OPERATION_TIMEOUT_MS")
  const timeoutMs = Number(timeout)
  // Node timers accept positive delays up to 2^31 − 1 milliseconds.
  if (
    !/^[1-9]\d*$/.test(timeout) ||
    !Number.isInteger(timeoutMs) ||
    timeoutMs > 2_147_483_647
  )
    invalid("R2_OPERATION_TIMEOUT_MS")
  return {
    endpoint: new URL(endpoint).origin,
    credentials: {
      accessKeyId: required("R2_ACCESS_KEY_ID"),
      secretAccessKey: required("R2_SECRET_ACCESS_KEY"),
    },
    bucket,
    timeoutMs,
  }
}
