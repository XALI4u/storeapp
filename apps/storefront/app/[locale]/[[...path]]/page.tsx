import { Suspense } from "react"
import { permanentRedirect, redirect } from "@/i18n/navigation"
import { site, siteHref } from "@/config/site"
import { redirectQuery } from "@workspace/theme-contract/routing"
import { resolvePage, type SitePageProps } from "@/features/pages/resolve"
import { SiteScreen } from "@/features/pages/screen"
import { pageMetadata } from "@/features/seo/metadata"

export async function generateMetadata({
  params,
  searchParams,
}: SitePageProps) {
  const match = await resolvePage(params)
  if (match.kind === "redirect") return { robots: { index: false } }
  return pageMetadata(match.pageId, match.locale, match.params, searchParams)
}

export function generateStaticParams({
  params,
}: {
  params: { locale: string }
}) {
  return site.routes[params.locale]!.filter((route) =>
    route.segments.every((part) => part.kind === "static")
  ).map((route) => ({ path: route.segments.map((part) => part.value) }))
}

async function ResolvedPage({ params, searchParams }: SitePageProps) {
  const match = await resolvePage(params, "encoded")
  if (match.kind === "redirect") {
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(await searchParams)) {
      for (const item of Array.isArray(value)
        ? value
        : value === undefined
          ? []
          : [value])
        query.append(key, item)
    }
    const href = siteHref({
      pageId: match.pageId,
      locale: match.locale,
      params: match.params,
      query: redirectQuery(match, query),
    })
    return (match.status === 308 ? permanentRedirect : redirect)({
      href,
      locale: match.locale,
    })
  }
  return (
    <SiteScreen
      pageId={match.pageId}
      locale={match.locale}
      params={match.params}
      searchParams={searchParams}
    />
  )
}

export default function Page(props: SitePageProps) {
  return (
    <Suspense fallback={null}>
      <ResolvedPage {...props} />
    </Suspense>
  )
}
