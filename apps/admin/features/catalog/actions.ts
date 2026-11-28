"use server"
import { applyBlueprint } from "@workspace/commerce/catalog/variants/library"
import { storefrontLocales } from "@workspace/themes/site"
import { revalidatePath } from "next/cache"
import { hasLocale } from "@workspace/i18n"
import {
  ItemError,
  type ItemInput,
  type ItemView,
  type ItemErrorCode,
} from "@workspace/commerce/catalog/items"
import {
  VariantError,
  type OptionBlueprint,
} from "@workspace/commerce/catalog/variants"
import { locales } from "@/i18n/config"
import { routes } from "@/config/routes"
import {
  getCommerceService,
  getItemService,
  publishItemChanges,
} from "./server"
import { getAdminAuth } from "@/features/auth/server"
import { headers } from "next/headers"
import { CAPABILITIES } from "@workspace/auth/access"

export type ItemActionState = {
  status:
    | "idle"
    | "saved"
    | "deleted"
    | "failed"
    | ItemErrorCode
    | "invalidSelection"
    | "duplicateCombination"
    | "compositionLocked"
  revision?: number
  item?: ItemView
  revalidationPending?: boolean
}
export async function saveItem(
  locale: string,
  id: string | null,
  revision: number | null,
  input: ItemInput,
  blueprint?: OptionBlueprint
): Promise<ItemActionState> {
  if (!hasLocale(locales, locale)) return { status: "invalid" }
  try {
    const item = await getItemService().save(
      id,
      revision,
      input,
      blueprint
        ? async (db, itemId, session) => {
            await applyBlueprint(
              db,
              session,
              getCommerceService(),
              storefrontLocales,
              blueprint,
              itemId,
              "draft",
              null
            )
          }
        : undefined
    )
    revalidatePath(routes.products, "layout")
    return {
      status: "saved",
      item,
      revalidationPending: !(await publishItemChanges()),
    }
  } catch (error) {
    if (error instanceof VariantError)
      return {
        status:
          error.code === "forbidden" ||
          error.code === "notInitialized" ||
          error.code === "compositionLocked" ||
          error.code === "duplicateCombination"
            ? error.code
            : "invalidSelection",
      }
    return { status: error instanceof ItemError ? error.code : "failed" }
  }
}
export async function removeItem(
  locale: string,
  id: string,
  revision: number
): Promise<ItemActionState> {
  if (!hasLocale(locales, locale)) return { status: "invalid" }
  try {
    await getItemService().remove(id, revision)
    revalidatePath(routes.products, "layout")
    return {
      status: "deleted",
      revalidationPending: !(await publishItemChanges()),
    }
  } catch (error) {
    return { status: error instanceof ItemError ? error.code : "failed" }
  }
}
export async function retryItemRevalidation(): Promise<ItemActionState> {
  try {
    await getAdminAuth().requireAccess(await headers(), [
      CAPABILITIES.catalogPublish,
    ])
    const complete = await publishItemChanges()
    revalidatePath(routes.products, "layout")
    return {
      status: complete ? "saved" : "failed",
      revalidationPending: !complete,
    }
  } catch {
    return { status: "failed" }
  }
}
export async function readItemCategories(id: string, after: string | null) {
  try {
    return {
      ok: true as const,
      data: await getItemService().categories(id, after),
    }
  } catch {
    return { ok: false as const }
  }
}
export async function linkItemCategory(
  locale: string,
  id: string,
  categoryId: string,
  revision: number,
  linked: boolean
): Promise<ItemActionState> {
  if (!hasLocale(locales, locale)) return { status: "invalid" }
  try {
    const linkedResult = await getItemService().linkCategory(
      id,
      categoryId,
      revision,
      linked
    )
    revalidatePath(routes.products, "layout")
    return {
      status: "saved",
      revision: linkedResult.revision,
      revalidationPending: !(await publishItemChanges()),
    }
  } catch (error) {
    return { status: error instanceof ItemError ? error.code : "failed" }
  }
}
