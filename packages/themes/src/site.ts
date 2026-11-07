import { compileSite, legacySite } from "@workspace/theme-contract/routing"
import type { SiteRequirements } from "@workspace/theme-contract/definition"
import { authoredSite } from "./generated/site.ts"
import { reservedPublicPaths } from "./generated/public-paths.ts"

export { authoredSite, reservedPublicPaths }
export {
  storefrontLocales,
  storefrontPaths,
  privatePages,
} from "./storefront-policy.ts"
import {
  storefrontLocales,
  storefrontPaths,
  privatePages,
} from "./storefront-policy.ts"

// Shared by the activation check and the storefront that renders its result.
export const storefrontSite = compileSite(
  authoredSite ?? legacySite(storefrontPaths, privatePages),
  {
    locales: storefrontLocales,
    requiredPages: Object.keys(storefrontPaths),
    privatePages,
    rootPageId: "home",
    reservedPrefixes: ["/api", "/trpc", "/_next", "/_vercel", "/sitemaps"],
    reservedPaths: [
      "/favicon.ico",
      "/sitemap.xml",
      "/robots.txt",
      ...reservedPublicPaths,
    ],
    redirectQueryKeys: [],
  }
)
for (const [locale, entries] of Object.entries(storefrontSite.routes))
  for (const entry of entries)
    if (
      Object.hasOwn(storefrontPaths, entry.pageId) &&
      entry.segments.some((part) => part.kind === "param")
    )
      throw new Error(
        `CORE_PAGE_REQUIRES_STATIC_ROUTE: ${locale}.${entry.pageId}`
      )

export const themeSiteRequirements = {
  pageIds: Object.keys(storefrontSite.definition.routes),
  locales: storefrontLocales,
  availableSources: [
    "store-profile",
    "category",
    "category-list",
    "customer-menu",
    "customer-login",
    "customer-register",
    "customer-account",
  ],
  requiredSlots: {
    login: ["customer-login"],
    register: ["customer-register"],
    account: ["customer-account"],
  },
  resources: Object.fromEntries(
    Object.entries(storefrontSite.definition.routes)
      .filter(([, route]) => route.resource)
      .map(([pageId]) => [pageId, "category" as const])
  ),
} satisfies SiteRequirements
