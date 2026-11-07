import { NextResponse, NextRequest } from "next/server"
import {
  decodePathname,
  resolveSiteRoute,
  redirectQuery,
  pageHref,
  type CompiledSite,
} from "@workspace/theme-contract/routing"

function localizedUrl(root: string, target: URL) {
  const result = new URL(root, target)
  const suffix = target.pathname === "/" ? "" : target.pathname
  result.pathname = result.pathname.replace(/\/$/, "") + suffix
  result.search = target.search
  return result.href
}

/** Small injectable HTTP adapter: language middleware keeps its own policy. */
export function createSiteProxy(
  site: CompiledSite,
  publicPaths: readonly string[],
  middleware: (request: NextRequest) => NextResponse,
  localeCookieName: string
) {
  return (request: NextRequest) => {
    let pathname: string
    try {
      pathname = decodeURIComponent(request.nextUrl.pathname)
    } catch {
      return new NextResponse(null, { status: 404 })
    }
    if (publicPaths.includes(pathname)) return NextResponse.next()
    const response = middleware(request)
    const segments = decodePathname(request.nextUrl.pathname)
    const locale = segments?.[0]
    if (response.headers.has("location")) {
      if (!locale || !site.policy.locales.includes(locale)) {
        const rootRequest = new NextRequest(new URL("/", request.url), {
          headers: request.headers,
        })
        const rootLocation = middleware(rootRequest).headers.get("location")
        if (rootLocation) {
          response.headers.set(
            "location",
            localizedUrl(rootLocation, new URL(request.url))
          )
        }
      }
      return response
    }
    if (locale && site.policy.locales.includes(locale)) {
      // With the host's always-prefix policy and no next-intl pathnames, this
      // rewrite keeps the same path. Preserve its raw encoding for Next params.
      const rewrite = response.headers.get("x-middleware-rewrite")
      if (rewrite) {
        const target = new URL(rewrite)
        target.pathname = request.nextUrl.pathname
        if (target.href === request.nextUrl.href) {
          // A prefixed URL already addresses this App Router page. Rewriting it
          // to itself makes Next 16.4.3 reprocess encoded percent sequences before
          // rendering. Keep next-intl's cookies/headers and continue routing.
          response.headers.delete("x-middleware-rewrite")
          // NextResponse.next() uses this protocol header (server/web/spec-extension/response.js).
          response.headers.set("x-middleware-next", "1")
        } else response.headers.set("x-middleware-rewrite", target.href)
      }
      const match = resolveSiteRoute(site, locale, segments!.slice(1))
      if (match.kind === "redirect") {
        const href = pageHref(site, {
          pageId: match.pageId,
          locale,
          params: match.params,
          query: redirectQuery(match, request.nextUrl.searchParams),
        })
        // Let next-intl apply its prefix policy without importing RSC navigation
        // (which pulls next/root-params into Proxy in the react-server build).
        const targetRequest = new NextRequest(new URL("/", request.url), {
          headers: request.headers,
        })
        targetRequest.cookies.set(localeCookieName, locale)
        const localizedRoot = middleware(targetRequest).headers.get("location")
        if (!localizedRoot) throw new Error("LOCALIZED_REDIRECT_REQUIRED")
        // Only derive the localized base from middleware: passing encoded resource
        // segments through it again would normalize percent sequences a second time.
        // Resolve authored redirects before React streaming commits a 200.
        const headers = new Headers(response.headers)
        headers.delete("x-middleware-rewrite")
        headers.delete("x-middleware-next")
        headers.set(
          "location",
          localizedUrl(localizedRoot, new URL(href, request.url))
        )
        return new NextResponse(null, { status: match.status, headers })
      }
    }
    return response
  }
}
