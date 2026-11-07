import "server-only"
import { createR2Storage } from "@workspace/storage/r2"

let client: ReturnType<typeof createR2Storage> | undefined

export function getMediaStorage() {
  return (client ??= createR2Storage(process.env)).storage
}
