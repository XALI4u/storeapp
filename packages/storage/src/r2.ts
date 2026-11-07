import "server-only"
import { readR2Config } from "./r2-config.ts"
import { createR2Adapter, createR2Client } from "./r2-adapter.ts"

export { readR2Config } from "./r2-config.ts"
export { StorageReadError } from "./r2-streams.ts"

/** Construct once per server process and reuse. No connection is made on import. */
export function createR2Storage(env: Parameters<typeof readR2Config>[0]) {
  const config = readR2Config(env)
  const client = createR2Client(config)
  return {
    storage: createR2Adapter(client, config),
    close: () => client.destroy(),
  }
}
