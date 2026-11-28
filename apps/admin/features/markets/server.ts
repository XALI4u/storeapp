import "server-only"
import { headers } from "next/headers"
import {
  createMarketService,
  completeMarketRevalidation,
} from "@workspace/commerce/markets/server"
import { MarketError } from "@workspace/commerce/markets"
import { connectDatabase } from "@workspace/database/server"
import { requestRevalidation } from "@workspace/revalidation/server"
import { getMarketRevalidationTarget } from "@/server/commerce-config"
import { getAdminAuth } from "@/features/auth/server"
import { getAuthConfig } from "@/server/auth-config"
import { storefrontLocales } from "@workspace/themes/site"
export function getMarketService() {
  return createMarketService({
    database: getAuthConfig().database,
    locales: storefrontLocales,
    authorize: async (required) => {
      const access = await getAdminAuth().getAccess(await headers(), required)
      if (access.status !== "authorized") throw new MarketError("forbidden")
      return access.userId
    },
  })
}
export async function publishMarketChanges() {
  try {
    const { db } = await connectDatabase(getAuthConfig().database)
    return completeMarketRevalidation(db, () =>
      requestRevalidation(getMarketRevalidationTarget())
    )
  } catch {
    return false
  }
}
