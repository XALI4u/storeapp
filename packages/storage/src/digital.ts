import "server-only"

import { createR2Storage, readR2Config } from "./r2.ts"

function environment(env: Readonly<Record<string, string | undefined>>) {
  return {
    R2_ENDPOINT: env.DIGITAL_R2_ENDPOINT,
    R2_BUCKET: env.DIGITAL_R2_BUCKET,
    R2_ACCESS_KEY_ID: env.DIGITAL_R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: env.DIGITAL_R2_SECRET_ACCESS_KEY,
    R2_OPERATION_TIMEOUT_MS: env.DIGITAL_R2_OPERATION_TIMEOUT_MS,
  }
}

export function digitalStorageReady(
  env: Readonly<Record<string, string | undefined>>
) {
  try {
    readR2Config(environment(env))
    return true
  } catch {
    return false
  }
}

export function createDigitalStorage(
  env: Readonly<Record<string, string | undefined>>
) {
  return createR2Storage(environment(env))
}
