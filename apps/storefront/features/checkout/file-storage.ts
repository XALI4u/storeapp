import "server-only"

import { digitalObject } from "@workspace/commerce/catalog/items/digital-file"
import { createDigitalStorage } from "@workspace/storage/digital"

let storage: ReturnType<typeof createDigitalStorage> | undefined

export function downloadStorage() {
  return (storage ??= createDigitalStorage(process.env)).storage
}

export async function digitalFilesAvailable(
  files: readonly { id: string; byteLength: number }[]
) {
  const unique = new Map(files.map((file) => [file.id, file]))
  for (const file of unique.values()) {
    const result = await downloadStorage().head(digitalObject(file.id))
    if (!result.ok || result.value.byteLength !== file.byteLength) return false
  }
  return true
}
