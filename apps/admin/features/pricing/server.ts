import "server-only"
import { headers } from "next/headers"
import {
  createPricingService,
  completePriceRevalidation,
} from "@workspace/commerce/pricing/server"
import {
  readPricingSettings,
  writePricingSettings,
} from "@workspace/commerce/pricing/settings"
import { CAPABILITIES as C, type Capability } from "@workspace/auth/access"
import { PriceError, type StorePricingSettings } from "@workspace/commerce/pricing"
import { connectDatabase } from "@workspace/database/server"
import { requestRevalidation } from "@workspace/revalidation/server"
import { getPriceRevalidationTarget } from "@/server/commerce-config"
import { getAdminAuth } from "@/features/auth/server"
import { getAuthConfig } from "@/server/auth-config"
async function authorizePricing(required: readonly Capability[]) {
  const access = await getAdminAuth().getAccess(await headers(), required)
  if (access.status !== "authorized") throw new PriceError("forbidden")
  return access.userId
}

export function getPricingService(): ReturnType<typeof createPricingService> {
  return createPricingService({
    database: getAuthConfig().database,
    authorize: authorizePricing,
  })
}

export async function getStorePricingSettings() {
  await authorizePricing([C.pricingRead])
  const { db } = await connectDatabase(getAuthConfig().database)
  return readPricingSettings(db)
}

export async function saveStorePricingSettings(
  revision: number,
  settings: StorePricingSettings
) {
  await authorizePricing([C.pricingWrite])
  const { db } = await connectDatabase(getAuthConfig().database)
  return writePricingSettings(db, revision, settings)
}

export async function publishPriceChanges() {
  try {
    const { db } = await connectDatabase(getAuthConfig().database)
    return await completePriceRevalidation(db, () =>
      requestRevalidation(getPriceRevalidationTarget())
    )
  } catch {
    return false
  }
}
