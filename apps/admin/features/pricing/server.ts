import "server-only"
import { headers } from "next/headers"
import {
  createPricingService,
  completePriceRevalidation,
} from "@workspace/pricing/server"
import { PriceError } from "@workspace/pricing"
import { connectDatabase } from "@workspace/database/server"
import { requestRevalidation } from "@workspace/revalidation/server"
import { getPriceRevalidationTarget } from "@/server/commerce-config"
import { getAdminAuth } from "@/features/auth/server"
import { getAuthConfig } from "@/server/auth-config"
export function getPricingService() {
  return createPricingService({
    database: getAuthConfig().database,
    authorize: async (required) => {
      const access = await getAdminAuth().getAccess(await headers(), required)
      if (access.status !== "authorized") throw new PriceError("forbidden")
      return access.userId
    },
  })
}
export async function publishPriceChanges() {
  try {
    const { db } = await connectDatabase(getAuthConfig().database)
    return completePriceRevalidation(db, () =>
      requestRevalidation(getPriceRevalidationTarget())
    )
  } catch {
    return false
  }
}
