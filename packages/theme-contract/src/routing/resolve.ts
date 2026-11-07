import { fail, keys } from "../definition/check.ts"
import { matchSegments, parsePattern, validSegment } from "./pattern.ts"
import type { CompiledSite, PageTarget, RouteMatch } from "./types.ts"

function reserved(site: CompiledSite, segments: readonly string[]) {
  return (
    [
      ...site.policy.reservedPrefixes,
      ...site.policy.locales.map((locale) => `/${locale}`),
    ].some((prefix) => {
      const parts = parsePattern(prefix, "reservedPrefix")
      return (
        parts.length <= segments.length &&
        parts.every((part, index) => part.value === segments[index])
      )
    }) ||
    site.policy.reservedPaths.some(
      (path) =>
        matchSegments(parsePattern(path, "reservedPath"), segments) !== null
    )
  )
}
function targetSegments(site: CompiledSite, target: PageTarget) {
  const routes = site.routes[target.locale]
  if (!routes) fail("UNSUPPORTED_LOCALE", target.locale)
  const route = routes.find((route) => route.pageId === target.pageId)
  if (!route) fail("UNKNOWN_PAGE", target.pageId)
  const params = target.params ?? {}
  keys(
    params,
    route.segments
      .filter((part) => part.kind === "param")
      .map((part) => part.value),
    [],
    "params"
  )
  const segments = route.segments.map((part) =>
    part.kind === "static" ? part.value : params[part.value]!
  )
  if (segments.some((part) => !validSegment(part)))
    fail("INVALID_ROUTE_PARAMETER", target.pageId)
  if (reserved(site, segments)) fail("RESERVED_ROUTE", target.pageId)
  const actual = routes.find(
    (candidate) => matchSegments(candidate.segments, segments) !== null
  )
  if (actual?.pageId !== target.pageId)
    fail("SHADOWED_ROUTE_PARAMETERS", target.pageId)
  return segments
}

/** Receives already-decoded Next params. Never decode these values again. */
export function resolveSiteRoute(
  site: CompiledSite,
  locale: string,
  segments: readonly string[]
): RouteMatch {
  const routes = site.routes[locale]
  if (
    !routes ||
    segments.some((part) => !validSegment(part)) ||
    reserved(site, segments)
  )
    return { kind: "not-found" }
  for (const route of routes) {
    const params = matchSegments(route.segments, segments)
    if (params) return { kind: "page", pageId: route.pageId, params }
  }
  for (const entry of site.redirects[locale]!) {
    const params = matchSegments(entry.segments, segments)
    if (!params) continue
    const redirect = entry.redirect
    const targetParams = Object.fromEntries(
      Object.entries(redirect.to.params).map(([key, value]) => [
        key,
        "from" in value ? params[value.from]! : value.literal,
      ])
    )
    // Reject target parameters that land on another page or reserved endpoint.
    try {
      targetSegments(site, {
        pageId: redirect.to.pageId,
        locale,
        params: targetParams,
      })
    } catch {
      return { kind: "not-found" }
    }
    return {
      kind: "redirect",
      pageId: redirect.to.pageId,
      params: targetParams,
      queryKeys: redirect.queryKeys,
      status: redirect.kind === "permanent" ? 308 : 307,
    }
  }
  return { kind: "not-found" }
}

/** Locale chooses a localized pattern; the host's next-intl adapter adds prefix. */
export function pageHref(site: CompiledSite, target: PageTarget): string {
  const path = `/${targetSegments(site, target).map(encodeURIComponent).join("/")}`
  const search = new URLSearchParams()
  for (const [key, value] of target.query ?? []) search.append(key, value)
  const query = search.toString()
  return `${path}${query ? `?${query}` : ""}${target.hash !== undefined ? `#${encodeURIComponent(target.hash)}` : ""}`
}

/** Raw pathname adapter for HTTP callers/tests, distinct from decoded Next params. */
export function decodePathname(pathname: string): readonly string[] | null {
  if (
    !pathname.startsWith("/") ||
    pathname.includes("?") ||
    pathname.includes("#")
  )
    return null
  if (pathname === "/") return []
  try {
    const segments = pathname.slice(1).split("/").map(decodeURIComponent)
    return segments.every(validSegment) ? segments : null
  } catch {
    return null
  }
}
export function redirectQuery(
  match: Extract<RouteMatch, { kind: "redirect" }>,
  query: URLSearchParams
) {
  return Array.from(query).filter(([key]) => match.queryKeys.includes(key))
}
