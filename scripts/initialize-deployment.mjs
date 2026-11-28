import { initializePaymentAdmin } from "../packages/payments/src/payment-admin.ts"
import { initializeOrders } from "../packages/commerce/src/orders/server.ts"
import { initializeInventory } from "../packages/commerce/src/inventory/server.ts"
import { initializeCarts } from "../packages/commerce/src/carts/initialize.ts"
import { initializeMarkets } from "../packages/commerce/src/markets/initialize.ts"
import { initializePricing } from "../packages/commerce/src/pricing/initialize.ts"
import { initializeCommerce } from "../packages/commerce/src/catalog/variants/initialize.ts"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { readAuthConfig } from "../packages/auth/src/config.ts"
import { ADMIN_SESSION_AUDIENCE } from "../packages/auth/src/paths.ts"
import { initializeAuthDatabase } from "../packages/auth/src/initialize.ts"
import {
  connectDatabase,
  getDatabase,
} from "../packages/database/src/server.ts"
import {
  initializeDatabase,
  readInitializationPolicy,
} from "../packages/database/src/initialization.ts"
import { initializeItems } from "../packages/commerce/src/catalog/items/initialize.ts"
import { initializeCategories } from "../packages/commerce/src/catalog/categories/initialize.ts"
import {
  initializePresentation,
  readPresentation,
  StoreNotReadyError,
} from "../packages/database/src/store.ts"
import {
  INSTALLATION_COLLECTION,
  INSTALLATION_KEY,
} from "../packages/database/src/store-contract.ts"
import { storefrontLocales } from "../packages/themes/src/storefront-policy.ts"

/** Build task only: no local env loading, account creation, grants or setup secrets. */
export async function initializeDeployment(env) {
  if (env.VERCEL !== "1" || env.VERCEL_ENV !== "production") return false
  const policy = readInitializationPolicy(env)
  const config = readAuthConfig(
    { ...env, NODE_ENV: "production" },
    {
      originKey: "ADMIN_URL",
      cookiePrefix: ADMIN_SESSION_AUDIENCE,
      usage: "setup-issuer",
    }
  )
  try {
    const { db } = await connectDatabase(config.database)
    const topology = await db.admin().command({ hello: 1 })
    if (!topology.setName && topology.msg !== "isdbgrid")
      throw new Error("DATABASE_TRANSACTIONS_REQUIRED")
    await initializeDatabase(
      db,
      [
        {
          id: "identity-indexes",
          run: () =>
            initializeAuthDatabase(config, { preserveExistingIndexes: true }),
        },
        {
          id: "item-indexes",
          run: () => initializeItems(db, storefrontLocales),
        },
        {
          id: "commerce-indexes",
          run: () => initializeCommerce(db),
        },
        {
          id: "market-indexes",
          run: () => initializeMarkets(db),
        },
        {
          id: "pricing-indexes",
          run: () => initializePricing(db),
        },
        {
          id: "cart-indexes",
          run: () => initializeCarts(db),
        },
        {
          id: "inventory-indexes",
          run: () => initializeInventory(db),
        },
        {
          id: "order-indexes",
          run: () => initializeOrders(db),
        },
        {
          id: "payment-admin-indexes",
          run: () => initializePaymentAdmin(db),
        },
        {
          id: "category-indexes",
          run: () => initializeCategories(db, storefrontLocales),
        },
        {
          id: "store-presentation",
          async run() {
            if (
              !(await db
                .collection(INSTALLATION_COLLECTION)
                .findOne(
                  { key: INSTALLATION_KEY, status: "complete" },
                  { projection: { _id: 1 } }
                ))
            )
              return
            try {
              await readPresentation(db)
              return
            } catch (error) {
              if (
                !(error instanceof StoreNotReadyError) ||
                error.reason !== "theme"
              )
                throw error
            }
            const { getInitialPresentation } =
              await import("../packages/themes/src/catalog.ts")
            await initializePresentation(db, getInitialPresentation())
          },
        },
      ],
      policy
    )
    return true
  } finally {
    await getDatabase(config.database).client.close()
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    if (process.argv.length !== 2)
      throw new Error("INVALID_INITIALIZATION_ARGUMENT")
    const initialized = await initializeDeployment(process.env)
    console.log(
      initialized
        ? "Deployment database initialization completed."
        : "Automatic database initialization skipped outside Vercel Production."
    )
  } catch (error) {
    // Configuration errors contain field names only; driver errors may contain credentials/PII.
    const safe =
      error?.name === "AuthConfigurationError" ||
      error?.name === "DatabaseConfigurationError" ||
      /^(INITIALIZATION_|INVALID_INITIALIZATION_|DATABASE_TRANSACTIONS_REQUIRED)/.test(
        error?.message ?? ""
      )
    console.error(
      safe
        ? error.message
        : "DEPLOYMENT_INITIALIZATION_FAILED: check database access and index compatibility."
    )
    process.exitCode = 1
  }
}
