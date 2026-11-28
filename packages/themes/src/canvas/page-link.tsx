"use client"

import Link from "next/link"
import type { ComponentProps } from "react"
import { usePageHref } from "@workspace/theme-contract/navigation"
import type { PageTarget } from "@workspace/theme-contract/routing"

export function PageLink({
  pageId,
  locale,
  params,
  query,
  hash,
  ...props
}: PageTarget & Omit<ComponentProps<typeof Link>, "href">) {
  const href = usePageHref({ pageId, locale, params, query, hash })
  return <Link {...props} href={href} />
}
