import { readDatabaseConfig } from "../packages/database/src/config.ts"
import { getDatabase } from "../packages/database/src/server.ts"
import { createOrderService } from "../packages/commerce/src/orders/server.ts"
import { migrateSubscriptionServices } from "../packages/commerce/src/orders/subscriptions.ts"
import { createMoyasarReader } from "../packages/payments/src/moyasar.ts"
import { paymentVault, readProviderConnection } from "../packages/payments/src/provider-connections.ts"
import { stripeOperations } from "../packages/payments/src/stripe-connection.ts"
import { createTabbyReader } from "../packages/payments/src/tabby.ts"
import { createTamaraReader } from "../packages/payments/src/tamara.ts"
import { loadLocalEnvironment } from "./environment.mjs"

const reconciliation = {
  "reconcile-moyasar": async (db) =>
    createMoyasarReader(await requireConnection(db, "moyasar")),
  "reconcile-stripe": async (db) => {
    const stripe = await stripeOperations(
      db,
      paymentVault(process.env)
    )
    if (!stripe) throw new Error("STRIPE_CONNECTION_UNAVAILABLE")
    return stripe.intentReader()
  },
  "reconcile-tabby": async (db) =>
    createTabbyReader({ ...await requireConnection(db, "tabby"), sandboxOnly: true }),
  "reconcile-tamara": async (db) =>
    createTamaraReader({
      ...await requireConnection(db, "tamara"),
      environment: "sandbox",
    }),
}

async function requireConnection(db, provider) {
  const connection = await readProviderConnection(db, paymentVault(process.env), provider)
  if (!connection) throw new Error("PAYMENT_PROVIDER_NOT_CONFIGURED")
  return connection
}

async function run([command, value, ...extra]) {
  const reconcile = Object.hasOwn(reconciliation, command)
  const expire = command === "expire-holds"
  const migrate = command === "migrate-subscriptions"
  const limit = Number(value)
  if (
    extra.length ||
    (!reconcile && !expire && !migrate) ||
    (migrate ? value !== undefined : !value) ||
    (expire &&
      (!/^\d+$/.test(value) || !Number.isSafeInteger(limit) || limit < 1))
  ) {
    console.error(
      `Usage: pnpm orders:maintenance ${Object.keys(reconciliation).join("|")} <payment-id> | expire-holds <batch-size> | migrate-subscriptions`
    )
    return 1
  }

  const { client, db } = getDatabase(readDatabaseConfig(process.env))
  try {
    if (migrate) {
      const count = await migrateSubscriptionServices(db)
      console.log(
        `Subscription migration complete. Linked subscriptions: ${count}.`
      )
      return 0
    }
    const reader = reconcile ? await reconciliation[command](db) : null
    const orders = createOrderService({ client, db, env: process.env })
    if (reader) {
      const status = await orders.reconcilePayment(reader, value)
      console.log(status)
    } else {
      await orders.expireDueHolds(limit)
      console.log("Expired hold batch processed.")
    }
    return 0
  } finally {
    await client.close()
  }
}

try {
  loadLocalEnvironment("storefront")
  process.exitCode = await run(process.argv.slice(2))
} catch {
  console.error("Order maintenance failed. Check configuration and retry.")
  process.exitCode = 1
}
