import "server-only"
import { readRevalidationTarget } from "@workspace/revalidation/server"
import { CATEGORY_REVALIDATION_PATH } from "@workspace/commerce/catalog/categories"
export const getCategoryRevalidationTarget = () =>
  readRevalidationTarget(process.env, CATEGORY_REVALIDATION_PATH)
