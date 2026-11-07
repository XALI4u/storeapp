import { notFound } from "next/navigation"
import { hasLocale } from "@workspace/i18n"
import {
  resolveSiteRoute,
  decodePathname,
} from "@workspace/theme-contract/routing"
import { site } from "@/config/site"
import { locales } from "@/i18n/config"

export type SitePageProps = {
  params: Promise<{ locale: string; path?: string[] }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}
export async function resolvePage(
  params: SitePageProps["params"],
  encoding: "decoded" | "encoded" = "decoded"
) {
  const { locale, path = [] } = await params
  if (!hasLocale(locales, locale)) notFound()
  // Next 16.4.3 get-dynamic-param.js encodes values passed to page code.
  // Metadata receives the original params. Decode exactly once at this adapter,
  // keeping the routing contract and literal percent sequences unchanged.
  const segments =
    encoding === "encoded" ? decodePathname(`/${path.join("/")}`) : path
  if (!segments) notFound()
  const match = resolveSiteRoute(site, locale, segments)
  if (match.kind === "not-found") notFound()
  return { ...match, locale }
}
