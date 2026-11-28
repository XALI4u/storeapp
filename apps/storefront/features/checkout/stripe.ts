import { paymentVault } from "@workspace/payments/provider-connections"
import "server-only"

import { getDatabase } from "@workspace/database/server"
import { checkoutSimulationEnabled } from "@workspace/commerce/carts/simulation"
import { stripeOperations } from "@workspace/payments/stripe-connection"
import { getStoreDatabaseConfig } from "@/server/store-config"

export function stripeForStore() {
  const database = getStoreDatabaseConfig()
  if (!checkoutSimulationEnabled(database.uri, process.env)) return null
  const vault = paymentVault(process.env)
  return vault ? stripeOperations(getDatabase(database).db, vault) : null
}
