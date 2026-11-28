//#region page
import type { PageDefinition } from "@workspace/theme-contract/definition"

export const productPage = {
  layoutId: "index",
  bindings: {
    product: { source: "item", params: {} },
    commerce: {
      source: "item-commerce",
      params: {
        marketQuery: "market",
        currencyQuery: "currency",
        marketsCursorQuery: "markets-after",
        variantQuery: "variant",
        variantsCursorQuery: "variants-after",
        offersCursorQuery: "offers-after",
      },
    },
  },
  slots: {},
  metadata: {
    title: { kind: "data", binding: "product", field: "name" },
    description: { kind: "message", key: "welcome" },
  },
} as const satisfies PageDefinition
//#endregion

//#region navigation
;("use client")

import Link from "next/link"
import { usePageHref } from "@workspace/theme-contract/navigation"

export function CategoryLink({
  locale,
  handle,
  name,
}: {
  locale: string
  handle: string
  name: string
}) {
  const href = usePageHref({ pageId: "category", locale, params: { handle } })
  return <Link href={href}>{name}</Link>
}
//#endregion

//#region catalog
import type { PublicData } from "@workspace/theme-contract/definition"

export function catalogRows(list: PublicData["item-list"]) {
  return list.items.map((item) => ({
    id: item.id,
    name: item.name,
    image: item.image,
    target: item.target,
  }))
}
//#endregion
