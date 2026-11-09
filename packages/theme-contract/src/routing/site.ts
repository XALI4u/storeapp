import { fail, id, keys, record, serializable } from "../definition/check.ts"
import {
  comparePatterns,
  localizedPattern,
  matchSegments,
  overlaps,
  parsePattern,
  sameShape,
  validSegment,
} from "./pattern.ts"
import type {
  CompiledSite,
  RoutingPolicy,
  Segment,
  SiteDefinition,
} from "./types.ts"

function validatePatternObject(
  value: unknown,
  path: string,
  locales?: readonly string[],
  route = false
) {
  const pattern = record(value, path)
  keys(
    pattern,
    route ? ["path", "indexing"] : ["path"],
    route ? ["localizedPaths", "resource"] : ["localizedPaths"],
    path
  )
  const base = parsePattern(pattern.path, `${path}.path`)
  const names = base
    .filter((part) => part.kind === "param")
    .map((part) => part.value)
    .sort()
  if (pattern.localizedPaths !== undefined)
    for (const [locale, localized] of Object.entries(
      record(pattern.localizedPaths, `${path}.localizedPaths`)
    )) {
      if (
        !/^[a-zA-Z]+(?:-[a-zA-Z0-9]+)*$/.test(locale) ||
        (locales && !locales.includes(locale))
      )
        fail("UNSUPPORTED_ROUTE_LOCALE", `${path}.${locale}`)
      const next = parsePattern(localized, `${path}.${locale}`)
        .filter((part) => part.kind === "param")
        .map((part) => part.value)
        .sort()
      if (
        names.length !== next.length ||
        names.some((name, index) => name !== next[index])
      )
        fail("LOCALIZED_PARAMETERS_MISMATCH", `${path}.${locale}`)
    }
  if (route && pattern.indexing !== "index" && pattern.indexing !== "noindex")
    fail("INVALID_INDEXING", `${path}.indexing`)
  if (route && pattern.resource !== undefined) {
    const resource = record(pattern.resource, `${path}.resource`)
    keys(resource, ["source", "param"], [], `${path}.resource`)
    if (
      (resource.source !== "category" && resource.source !== "item") ||
      names.length !== 1 ||
      resource.param !== names[0]
    )
      fail("INVALID_ROUTE_RESOURCE", `${path}.resource`)
  }
}

export function validateSiteDefinition(value: unknown): SiteDefinition {
  serializable(value, "site")
  const site = record(value, "site")
  keys(site, ["routes", "redirects"], [], "site")
  const routes = record(site.routes, "routes")
  if (!Object.keys(routes).length) fail("MISSING_ROUTES", "routes")
  for (const [pageId, raw] of Object.entries(routes)) {
    id(pageId, `routes.${pageId}`)
    validatePatternObject(raw, `routes.${pageId}`, undefined, true)
  }
  if (!Array.isArray(site.redirects)) fail("INVALID_REDIRECTS", "redirects")
  for (const [index, raw] of site.redirects.entries()) {
    const path = `redirects.${index}`
    const redirect = record(raw, path)
    keys(redirect, ["from", "to", "kind", "queryKeys"], [], path)
    validatePatternObject(redirect.from, `${path}.from`)
    if (redirect.kind !== "permanent" && redirect.kind !== "temporary")
      fail("INVALID_REDIRECT_KIND", path)
    const target = record(redirect.to, `${path}.to`)
    keys(target, ["pageId", "params"], [], `${path}.to`)
    id(target.pageId, `${path}.to.pageId`)
    if (!Object.hasOwn(routes, target.pageId))
      fail("UNKNOWN_REDIRECT_TARGET", path)
    const sourceNames = parsePattern(record(redirect.from, path).path, path)
      .filter((part) => part.kind === "param")
      .map((part) => part.value)
    const targetNames = parsePattern(
      record(routes[target.pageId], path).path,
      path
    )
      .filter((part) => part.kind === "param")
      .map((part) => part.value)
    const params = record(target.params, `${path}.to.params`)
    keys(params, targetNames, [], `${path}.to.params`)
    for (const [key, raw] of Object.entries(params)) {
      const parameter = record(raw, `${path}.to.params.${key}`)
      if (Object.hasOwn(parameter, "from")) {
        keys(parameter, ["from"], [], path)
        if (
          typeof parameter.from !== "string" ||
          !sourceNames.includes(parameter.from)
        )
          fail("UNKNOWN_REDIRECT_PARAMETER", path)
      } else {
        keys(parameter, ["literal"], [], path)
        if (!validSegment(parameter.literal))
          fail("INVALID_REDIRECT_PARAMETER", path)
      }
    }
    if (
      !Array.isArray(redirect.queryKeys) ||
      redirect.queryKeys.some((key) => typeof key !== "string" || !key) ||
      new Set(redirect.queryKeys).size !== redirect.queryKeys.length
    )
      fail("INVALID_REDIRECT_QUERY", path)
  }
  return value as SiteDefinition
}

export function defineSite<const S extends SiteDefinition>(site: S): S {
  validateSiteDefinition(site)
  return site
}

function matchesReserved(pattern: readonly Segment[], policy: RoutingPolicy) {
  for (const prefix of [
    ...policy.reservedPrefixes,
    ...policy.locales.map((locale) => `/${locale}`),
  ]) {
    const parts = parsePattern(prefix, "reservedPrefix")
    if (
      parts.length <= pattern.length &&
      parts.every(
        (part, index) =>
          pattern[index]!.kind === "static" &&
          pattern[index]!.value === part.value
      )
    )
      return true
  }
  return policy.reservedPaths.some((path) =>
    sameShape(pattern, parsePattern(path, "reservedPath"))
  )
}

/** Compile against the host's languages and real reserved endpoints/assets. */
export function compileSite(
  value: unknown,
  policy: RoutingPolicy
): CompiledSite {
  const definition = validateSiteDefinition(value)
  if (
    !policy.locales.length ||
    new Set(policy.locales).size !== policy.locales.length
  )
    fail("INVALID_ROUTING_LOCALES", "policy.locales")
  for (const pageId of [...policy.requiredPages, policy.rootPageId])
    if (!Object.hasOwn(definition.routes, pageId))
      fail("MISSING_REQUIRED_PAGE", `routes.${pageId}`)
  for (const pageId of policy.privatePages)
    if (definition.routes[pageId]?.indexing === "index")
      fail("PRIVATE_PAGE_INDEXED", `routes.${pageId}`)
  for (const [pageId, route] of Object.entries(definition.routes))
    validatePatternObject(route, `routes.${pageId}`, policy.locales, true)
  for (const [index, redirect] of definition.redirects.entries()) {
    validatePatternObject(
      redirect.from,
      `redirects.${index}.from`,
      policy.locales
    )
    if (
      redirect.queryKeys.some((key) => !policy.redirectQueryKeys.includes(key))
    )
      fail("UNDECLARED_REDIRECT_QUERY", `redirects.${index}`)
  }
  const compiled: CompiledSite = {
    definition,
    policy,
    routes: Object.fromEntries(
      policy.locales.map((locale) => [
        locale,
        Object.entries(definition.routes)
          .map(([pageId, route]) => ({
            pageId,
            segments: parsePattern(
              localizedPattern(route, locale),
              `routes.${pageId}.${locale}`
            ),
          }))
          .sort(comparePatterns),
      ])
    ),
    redirects: Object.fromEntries(
      policy.locales.map((locale) => [
        locale,
        definition.redirects
          .map((redirect) => ({
            redirect,
            segments: parsePattern(
              localizedPattern(redirect.from, locale),
              `redirects.${locale}`
            ),
          }))
          .sort(comparePatterns),
      ])
    ),
  }
  for (const locale of policy.locales) {
    const routes = compiled.routes[locale]!,
      redirects = compiled.redirects[locale]!
    if (
      routes.find((route) => route.pageId === policy.rootPageId)!.segments
        .length
    )
      fail("ROOT_PAGE_NOT_ROOT", locale)
    for (const [index, route] of routes.entries()) {
      if (matchesReserved(route.segments, policy))
        fail("RESERVED_ROUTE", `${locale}.${route.pageId}`)
      if (
        routes
          .slice(index + 1)
          .some((other) => sameShape(route.segments, other.segments))
      )
        fail("AMBIGUOUS_ROUTE", `${locale}.${route.pageId}`)
    }
    for (const [index, redirect] of redirects.entries()) {
      if (matchesReserved(redirect.segments, policy))
        fail("RESERVED_REDIRECT", locale)
      // Redirect sources are separate from the published pages. This also
      // excludes redirect chains and self loops because every target is a page.
      if (routes.some((route) => overlaps(redirect.segments, route.segments)))
        fail("REDIRECT_ROUTE_COLLISION", locale)
      if (
        redirects
          .slice(index + 1)
          .some((other) => overlaps(redirect.segments, other.segments))
      )
        fail("AMBIGUOUS_REDIRECT", locale)
      const target = routes.find(
        (route) => route.pageId === redirect.redirect.to.pageId
      )!
      const targetPattern = target.segments.map((part) => {
        if (part.kind === "static") return part
        const binding = redirect.redirect.to.params[part.value]!
        return "literal" in binding
          ? { kind: "static" as const, value: binding.literal }
          : part
      })
      if (matchesReserved(targetPattern, policy))
        fail("RESERVED_REDIRECT_TARGET", locale)
      // Literal-only mappings must resolve to their declared page, not a more
      // specific route. Variable mappings receive the same check at resolution.
      if (targetPattern.every((part) => part.kind === "static")) {
        const actual = routes.find((route) =>
          matchSegments(
            route.segments,
            targetPattern.map((part) => part.value)
          )
        )
        if (actual?.pageId !== target.pageId)
          fail("SHADOWED_REDIRECT_TARGET", locale)
      }
    }
  }
  return compiled
}

/** Explicit legacy adapter. The caller supplies its current routes and privacy. */
export function legacySite(
  routes: Readonly<Record<string, string>>,
  privatePages: readonly string[]
): SiteDefinition {
  return defineSite({
    routes: Object.fromEntries(
      Object.entries(routes).map(([pageId, path]) => [
        pageId,
        { path, indexing: privatePages.includes(pageId) ? "noindex" : "index" },
      ])
    ),
    redirects: [],
  })
}
