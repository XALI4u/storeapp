import "server-only"
import { notFound } from "next/navigation"
import { parseCategoryCursor } from "@workspace/catalog/categories/public"
import { CategoryError } from "@workspace/catalog/categories"
import type {
  PublicBinding,
  PublicBindingValues,
  CategoryCard,
} from "@workspace/theme-contract/definition"
import { getCategoryList } from "@/server/categories"
import type { Locale } from "@/i18n/config"
import { categoryTarget, type pageResource } from "./resources"

export type PublicQueries = Readonly<Record<string, string | null>>
export type PageSearchParams = Promise<
  Record<string, string | string[] | undefined>
>
export async function publicQueries(
  groups: readonly Readonly<Record<string, PublicBinding>>[],
  searchParams?: PageSearchParams
): Promise<PublicQueries> {
  const names = [
    ...new Set(
      groups.flatMap((group) =>
        Object.values(group).flatMap((binding) =>
          binding.source === "category-list" && binding.params.cursorQuery
            ? [binding.params.cursorQuery]
            : []
        )
      )
    ),
  ]
  if (!names.length) return {}
  const query = searchParams ? await searchParams : {}
  return Object.fromEntries(
    names.map((name) => {
      const value = query[name]
      if (Array.isArray(value)) notFound()
      try {
        const cursor = parseCategoryCursor(value)
        return [name, cursor ? `${cursor.position}:${cursor.id}` : null]
      } catch (error) {
        if (error instanceof CategoryError) notFound()
        throw error
      }
    })
  )
}

export async function resolvePublicBindings(
  bindings: Readonly<Record<string, PublicBinding>>,
  store: { name: string },
  locale: Locale,
  resource: Awaited<ReturnType<typeof pageResource>>,
  queries: PublicQueries,
  pageId: string
): Promise<PublicBindingValues> {
  const result: Record<string, PublicBindingValues[string]> = {}
  for (const [key, binding] of Object.entries(bindings)) {
    if (binding.source === "store-profile") {
      result[key] = { name: store.name }
      continue
    }
    if (binding.source === "category") {
      if (!resource) throw new Error("CATEGORY_RESOURCE_REQUIRED")
      result[key] = {
        id: resource.id,
        name: resource.name,
        slug: resource.slug,
        description: resource.description,
        image: resource.image,
        target: categoryTarget(pageId, locale, resource.slug),
      }
      continue
    }
    if (binding.params.parent === "current" && !resource)
      throw new Error("CATEGORY_RESOURCE_REQUIRED")
    const cursor = binding.params.cursorQuery
      ? (queries[binding.params.cursorQuery] ?? null)
      : null
    let list: Awaited<ReturnType<typeof getCategoryList>>
    try {
      list = await getCategoryList(
        locale,
        binding.params.parent === "root" ? null : resource!.id,
        cursor
      )
    } catch (error) {
      if (
        error instanceof Error &&
        error.name === "CategoryError" &&
        "code" in error &&
        error.code === "invalid"
      )
        notFound()
      throw error
    }
    const items: CategoryCard[] = list.items.map((item) => ({
      id: item.id,
      name: item.name,
      slug: item.slug,
      image: item.image,
      target:
        binding.params.pageId === null
          ? null
          : categoryTarget(binding.params.pageId, locale, item.slug),
    }))
    result[key] = { items, next: list.next }
  }
  return result
}
