import "server-only"
import { readRevalidationTarget } from "@workspace/revalidation/server"
import { ITEM_REVALIDATION_PATH } from "@workspace/commerce/catalog/items"
export const getItemRevalidationTarget = () =>
  readRevalidationTarget(process.env, ITEM_REVALIDATION_PATH)
