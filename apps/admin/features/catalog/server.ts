import { createCommerceService } from "@workspace/catalog/variants/server"
import { VariantError } from "@workspace/catalog/variants"
import "server-only"
import { headers } from "next/headers"
import {
  createItemService,
  completeItemRevalidation,
} from "@workspace/catalog/items/server"
import { connectDatabase } from "@workspace/database/server"
import { requestRevalidation } from "@workspace/revalidation/server"
import { getItemRevalidationTarget } from "@/server/item-config"
import { ItemError } from "@workspace/catalog/items"
import { getAdminAuth } from "@/features/auth/server"
import { getAuthConfig } from "@/server/auth-config"
import { storefrontLocales } from "@workspace/themes/site"

export function getItemService() {
  return createItemService({
    database: getAuthConfig().database,
    locales: storefrontLocales,
    authorize: async (required) => {
      const access = await getAdminAuth().getAccess(await headers(), required)
      if (access.status !== "authorized") throw new ItemError("forbidden")
      return access.userId
    },
  })
}

export async function publishItemChanges() {
  try {
    const { db } = await connectDatabase(getAuthConfig().database)
    return await completeItemRevalidation(db, () =>
      requestRevalidation(getItemRevalidationTarget())
    )
  } catch {
    return false
  }
}

export function getCommerceService() {
  return createCommerceService({
    database: getAuthConfig().database,
    locales: storefrontLocales,
    authorize: async (required) => {
      const access = await getAdminAuth().getAccess(await headers(), required)
      if (access.status !== "authorized") throw new VariantError("forbidden")
      return access.userId
    },
  })
}
