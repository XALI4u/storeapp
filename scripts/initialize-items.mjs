import { initializePaymentAdmin } from "../packages/payments/src/payment-admin.ts"
import { initializeOrders } from "../packages/commerce/src/orders/server.ts"
import { initializeSandboxDispatch } from "../packages/shipping/src/dispatch.ts"
import { initializeInventory } from "../packages/commerce/src/inventory/server.ts"
import { initializeCarts } from "../packages/commerce/src/carts/initialize.ts"
import { initializeMarkets } from "../packages/commerce/src/markets/initialize.ts"
import { initializePricing } from "../packages/commerce/src/pricing/initialize.ts"
import { initializeCommerce } from "../packages/commerce/src/catalog/variants/initialize.ts"
import { readDatabaseConfig } from "../packages/database/src/config.ts"
import {
  connectDatabase,
  getDatabase,
} from "../packages/database/src/server.ts"
import { initializeItems } from "../packages/commerce/src/catalog/items/initialize.ts"
import { storefrontLocales } from "../packages/themes/src/site.ts"
import { loadLocalEnvironment } from "./environment.mjs"
let config
try {
  if (process.argv.length !== 2) throw new Error("INVALID_ARGUMENT")
  loadLocalEnvironment("admin")
  config = readDatabaseConfig(process.env)
  const { db } = await connectDatabase(config)
  await initializeItems(db, storefrontLocales)
  await initializeCommerce(db)
  await initializeMarkets(db)
  await initializePricing(db)
  await initializeCarts(db)
  await initializeInventory(db)
  await initializeOrders(db)
  await initializePaymentAdmin(db)
  await initializeSandboxDispatch(db)
  console.log("Item indexes are ready. Existing grants are unchanged.")
} catch {
  console.error(
    "Item initialization failed. Check configuration, replica set and unique slugs."
  )
  process.exitCode = 1
} finally {
  if (config) await getDatabase(config).client.close()
}
