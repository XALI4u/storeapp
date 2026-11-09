export type RoutePattern = Readonly<{
  path: string
  localizedPaths?: Readonly<Record<string, string>>
}>
export type SiteRoute = RoutePattern &
  Readonly<{
    indexing: "index" | "noindex"
    resource?: Readonly<{ source: "category" | "item"; param: string }>
  }>
export type RedirectParameter =
  Readonly<{ from: string }> | Readonly<{ literal: string }>
export type SiteRedirect = Readonly<{
  from: RoutePattern
  to: Readonly<{
    pageId: string
    params: Readonly<Record<string, RedirectParameter>>
  }>
  kind: "permanent" | "temporary"
  queryKeys: readonly string[]
}>
export type SiteDefinition = Readonly<{
  routes: Readonly<Record<string, SiteRoute>>
  redirects: readonly SiteRedirect[]
}>
/** Host-owned routing constraints; authors cannot redefine technical endpoints. */
export type RoutingPolicy = Readonly<{
  locales: readonly string[]
  reservedPrefixes: readonly string[]
  reservedPaths: readonly string[]
  requiredPages: readonly string[]
  privatePages: readonly string[]
  rootPageId: string
  redirectQueryKeys: readonly string[]
}>
export type Segment = Readonly<{ kind: "static" | "param"; value: string }>
export type RouteEntry = Readonly<{
  pageId: string
  segments: readonly Segment[]
}>
export type RedirectEntry = Readonly<{
  redirect: SiteRedirect
  segments: readonly Segment[]
}>
export type CompiledSite = Readonly<{
  definition: SiteDefinition
  policy: RoutingPolicy
  routes: Readonly<Record<string, readonly RouteEntry[]>>
  redirects: Readonly<Record<string, readonly RedirectEntry[]>>
}>
export type PageTarget = Readonly<{
  pageId: string
  locale: string
  params?: Readonly<Record<string, string>>
  query?: readonly (readonly [string, string])[] | URLSearchParams
  /** Unencoded fragment text, without the leading #. */
  hash?: string
}>
export type RouteMatch =
  | Readonly<{
      kind: "page"
      pageId: string
      params: Readonly<Record<string, string>>
    }>
  | Readonly<{
      kind: "redirect"
      pageId: string
      params: Readonly<Record<string, string>>
      queryKeys: readonly string[]
      status: 307 | 308
    }>
  | Readonly<{ kind: "not-found" }>
