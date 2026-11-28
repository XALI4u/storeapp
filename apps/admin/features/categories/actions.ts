"use server"
import { revalidatePath } from "next/cache"
import { hasLocale } from "@workspace/i18n"
import {
  CategoryError,
  type CategoryInput,
  type CategoryView,
  type CategoryErrorCode,
} from "@workspace/commerce/catalog/categories"
import { locales } from "@/i18n/config"
import { routes } from "@/config/routes"
import { getCategoryService, publishCategoryChanges } from "./server"
import { getAdminAuth } from "@/features/auth/server"
import { headers } from "next/headers"
import { CAPABILITIES } from "@workspace/auth/access"

export type CategoryActionState = {
  status: "idle" | "saved" | "deleted" | "failed" | CategoryErrorCode
  category?: CategoryView
  revalidationPending?: boolean
}
export async function saveCategory(
  locale: string,
  id: string | null,
  revision: number | null,
  input: CategoryInput
): Promise<CategoryActionState> {
  if (!hasLocale(locales, locale)) return { status: "invalid" }
  try {
    const category = await getCategoryService().save(id, revision, input)
    revalidatePath(routes.categories, "layout")
    return {
      status: "saved",
      category,
      revalidationPending: !(await publishCategoryChanges()),
    }
  } catch (error) {
    return { status: error instanceof CategoryError ? error.code : "failed" }
  }
}
export async function removeCategory(
  locale: string,
  id: string,
  revision: number
): Promise<CategoryActionState> {
  if (!hasLocale(locales, locale)) return { status: "invalid" }
  try {
    await getCategoryService().remove(id, revision)
    revalidatePath(routes.categories, "layout")
    return {
      status: "deleted",
      revalidationPending: !(await publishCategoryChanges()),
    }
  } catch (error) {
    return { status: error instanceof CategoryError ? error.code : "failed" }
  }
}
export async function retryCategoryRevalidation(): Promise<CategoryActionState> {
  try {
    await getAdminAuth().requireAccess(await headers(), [
      CAPABILITIES.categoriesPublish,
    ])
    const complete = await publishCategoryChanges()
    revalidatePath(routes.categories, "layout")
    return {
      status: complete ? "saved" : "failed",
      revalidationPending: !complete,
    }
  } catch {
    return { status: "failed" }
  }
}
export async function browseCategoryParents(
  parentId: string | null,
  after: { position: number; id: string } | null
) {
  try {
    return {
      ok: true as const,
      data: await getCategoryService().list(parentId, after),
    }
  } catch {
    return { ok: false as const }
  }
}
