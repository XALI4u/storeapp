import "server-only"

import { headers } from "next/headers"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { connectDatabase } from "@workspace/database/server"
import { readMerchantOrder } from "@workspace/commerce/orders/server"
import { shippingVault, readProviderConnection } from "@workspace/shipping/connections"
import { isShippingProvider, shippingProviders, type ShipmentDispatch } from "@workspace/shipping/providers"
import { readShippingSettings } from "@workspace/shipping/settings"
import { getAdminAuth } from "@/features/auth/server"
import { getAuthConfig } from "@/server/auth-config"

export function sandboxShipmentEnvironment(uri: string) {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.VERCEL !== "1" &&
    /^mongodb:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/.test(uri)
  )
}

type ShipmentContext = {
  db: Awaited<ReturnType<typeof connectDatabase>>["db"]
  order: NonNullable<Awaited<ReturnType<typeof readMerchantOrder>>>
  dispatch: ShipmentDispatch
  canCreate: boolean
}

export async function shipmentContext(
  id: string,
  write: boolean
): Promise<ShipmentContext | null> {
  const required = write ? [C.ordersRead, C.shippingWrite] : [C.ordersRead]
  if (
    (await getAdminAuth().getAccess(await headers(), required)).status !==
    "authorized"
  )
    return null
  const config = getAuthConfig().database
  const { db } = await connectDatabase(config)
  const [order, { settings }] = await Promise.all([
    readMerchantOrder(db, id),
    readShippingSettings(db),
  ])
  const provider = order?.snapshot.shipping?.provider
  if (
    !sandboxShipmentEnvironment(config.uri) ||
    order?.status !== "paid" ||
    order.snapshot.adjustments !== "sandbox" ||
    !isShippingProvider(provider)
  )
    return null
  const options = settings?.providers?.[provider]
  if (!options) return null
  const credentials = await readProviderConnection(
    db,
    shippingVault(process.env),
    provider
  )
  if (!credentials) return null
  return {
    db,
    order,
    canCreate: options.enabled,
    dispatch: shippingProviders[provider].dispatch(db, {
      refreshToken: credentials.refreshToken,
      timeoutMs: options.timeoutMs,
    }),
  }
}
