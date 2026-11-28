import "server-only"
import { headers } from "next/headers"
import {
  createCategoryService,
  completeCategoryRevalidation,
} from "@workspace/commerce/catalog/categories/server"
import { connectDatabase } from "@workspace/database/server"
import { requestRevalidation } from "@workspace/revalidation/server"
import { getCategoryRevalidationTarget } from "@/server/category-config"
import { CategoryError } from "@workspace/commerce/catalog/categories"
import { getAdminAuth } from "@/features/auth/server"
import { getAuthConfig } from "@/server/auth-config"
import { storefrontLocales } from "@workspace/themes/site"

export function getCategoryService() {
  return createCategoryService({
    database: getAuthConfig().database,
    locales: storefrontLocales,
    authorize: async (required) => {
      const access = await getAdminAuth().getAccess(await headers(), required)
      if (access.status !== "authorized") throw new CategoryError("forbidden")
      return access.userId
    },
  })
}

export async function publishCategoryChanges() {
  try {
    const { db } = await connectDatabase(getAuthConfig().database)
    return await completeCategoryRevalidation(db, () =>
      requestRevalidation(getCategoryRevalidationTarget())
    )
  } catch {
    return false
  }
}
