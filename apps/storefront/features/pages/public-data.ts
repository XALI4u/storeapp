import { parseVariantSelection } from "@workspace/commerce/catalog/variants/public"
import { currencyScale, MoneyError } from "@workspace/commerce/money"
import { getPublicCommerce } from "@/server/commerce"
import { VariantError } from "@workspace/commerce/catalog/variants"
import "server-only"
import { parseItemCursor } from "@workspace/commerce/catalog/items/public"
import { ItemError } from "@workspace/commerce/catalog/items"
import { getItemList } from "@/server/items"
import { notFound } from "next/navigation"
import { parseCategoryCursor } from "@workspace/commerce/catalog/categories/public"
import { CategoryError } from "@workspace/commerce/catalog/categories"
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
          binding.source === "item-commerce"
            ? Object.values(binding.params).filter(
                (value): value is string => typeof value === "string"
              )
            : (binding.source === "category-list" ||
                  binding.source === "item-list") &&
                binding.params.cursorQuery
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
        const isItem = groups.some((group) =>
          Object.values(group).some(
            (binding) =>
              binding.source === "item-list" &&
              binding.params.cursorQuery === name
          )
        )
        const isCommerce = groups.some((group) =>
          Object.values(group).some(
            (binding) =>
              binding.source === "item-commerce" &&
              Object.values(binding.params).includes(name)
          )
        )
        const isCurrency = groups.some((group) =>
          Object.values(group).some(
            (binding) =>
              binding.source === "item-commerce" &&
              binding.params.currencyQuery === name
          )
        )
        if (isCurrency) {
          if (value === undefined || value === "") return [name, null]
          currencyScale(value)
          return [name, value as string]
        }
        if (
          value &&
          groups.some((group) =>
            Object.values(group).some(
              (binding) =>
                binding.source === "item-commerce" &&
                binding.params.variantQuery === name
            )
          )
        ) {
          parseVariantSelection(value)
          return [name, value]
        }
        if (isItem || isCommerce) return [name, parseItemCursor(value)]
        const cursor = parseCategoryCursor(value)
        return [name, cursor ? `${cursor.position}:${cursor.id}` : null]
      } catch (error) {
        if (
          error instanceof CategoryError ||
          error instanceof ItemError ||
          error instanceof MoneyError ||
          error instanceof VariantError
        )
          notFound()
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
    if (binding.source === "category" || binding.source === "item") {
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
    if (binding.source === "item-commerce") {
      if (!resource) throw new Error("ITEM_RESOURCE_REQUIRED")
      try {
        const commerce = await getPublicCommerce(
          locale,
          resource.id,
          queries[binding.params.variantQuery] ?? null,
          queries[binding.params.variantsCursorQuery] ?? null,
          queries[binding.params.offersCursorQuery] ?? null,
          binding.params.marketQuery
            ? (queries[binding.params.marketQuery] ?? null)
            : null,
          binding.params.currencyQuery
            ? (queries[binding.params.currencyQuery] ?? null)
            : null,
          binding.params.marketsCursorQuery
            ? (queries[binding.params.marketsCursorQuery] ?? null)
            : null,
          Boolean(binding.params.marketQuery),
          binding.params.offerMode
        )
        if (!commerce) notFound()
        result[key] = { ...commerce, queries: binding.params }
      } catch (error) {
        if (error instanceof VariantError) notFound()
        throw error
      }
      continue
    }
    if (binding.source === "item-list") {
      if (binding.params.category === "current" && !resource)
        throw new Error("CATEGORY_RESOURCE_REQUIRED")
      const list = await getItemList(
        locale,
        binding.params.category === "current" ? resource!.id : null,
        binding.params.cursorQuery
          ? (queries[binding.params.cursorQuery] ?? null)
          : null,
        binding.params.offerMode
      )
      result[key] = {
        items: list.items.map((item) => ({
          id: item.id,
          name: item.name,
          slug: item.slug,
          image: item.image,
          target:
            binding.params.pageId === null
              ? null
              : categoryTarget(binding.params.pageId, locale, item.slug),
        })),
        next: list.next,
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
