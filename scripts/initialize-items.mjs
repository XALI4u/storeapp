import { initializeOrders } from "../packages/orders/src/server.ts"
import { initializeInventory } from "../packages/inventory/src/server.ts"
import { initializeCarts } from "../packages/carts/src/initialize.ts"
import { initializeMarkets } from "../packages/markets/src/initialize.ts"
import { initializePricing } from "../packages/pricing/src/initialize.ts"
import { initializeCommerce } from "../packages/catalog/src/variants/initialize.ts"
import { readDatabaseConfig } from "../packages/database/src/config.ts"
import {
  connectDatabase,
  getDatabase,
} from "../packages/database/src/server.ts"
import { initializeItems } from "../packages/catalog/src/items/initialize.ts"
import { storefrontLocales } from "../packages/themes/src/site.ts"
let config
try {
  if (process.argv.length !== 2) throw new Error("INVALID_ARGUMENT")
  config = readDatabaseConfig(process.env)
  const { db } = await connectDatabase(config)
  await initializeItems(db, storefrontLocales)
  await initializeCommerce(db)
  await initializeMarkets(db)
  await initializePricing(db)
  await initializeCarts(db)
  await initializeInventory(db)
  await initializeOrders(db)
  console.log("Item indexes are ready. Existing grants are unchanged.")
} catch {
  console.error(
    "Item initialization failed. Check configuration, replica set and unique slugs."
  )
  process.exitCode = 1
} finally {
  if (config) await getDatabase(config).client.close()
}
