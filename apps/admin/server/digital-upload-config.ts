import "server-only"
import {
  createDigitalStorage,
  digitalStorageReady,
} from "@workspace/storage/digital"

export function digitalUploadLimit() {
  const limit = Number(process.env.DIGITAL_MAX_FILE_BYTES)
  return Number.isSafeInteger(limit) &&
    limit > 0 &&
    process.env.DIGITAL_R2_BUCKET !== process.env.R2_BUCKET &&
    digitalStorageReady(process.env)
    ? limit
    : null
}
let storage: ReturnType<typeof createDigitalStorage> | undefined
export function getDigitalUploadStorage() {
  storage ??= createDigitalStorage(process.env)
  return storage.storage
}
