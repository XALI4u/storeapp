import { compileSite } from "@workspace/theme-contract/routing"
import type { SiteRequirements } from "@workspace/theme-contract/definition"
import { authoredSite } from "./generated/site.ts"
import { reservedPublicPaths } from "./generated/public-paths.ts"

export { authoredSite, reservedPublicPaths }
export {
  storefrontLocales,
  storefrontPaths,
  privatePages,
  paymentReturnPath,
} from "./storefront-policy.ts"
import {
  storefrontLocales,
  storefrontPaths,
  privatePages,
  paymentReturnPath,
  defaultStorefrontSite,
} from "./storefront-policy.ts"

// Shared by the activation check and the storefront that renders its result.
export const storefrontSite = compileSite(
  authoredSite ?? defaultStorefrontSite,
  {
    locales: storefrontLocales,
    requiredPages: Object.keys(storefrontPaths),
    privatePages: [...privatePages, "cart", "checkout"],
    rootPageId: "home",
    reservedPrefixes: ["/api", "/trpc", "/_next", "/_vercel", "/sitemaps"],
    reservedPaths: [
      "/favicon.ico",
      "/sitemap.xml",
      "/robots.txt",
      paymentReturnPath,
      ...reservedPublicPaths,
    ],
    redirectQueryKeys: [],
  }
)
for (const [locale, entries] of Object.entries(storefrontSite.routes))
  for (const entry of entries)
    if (
      (Object.hasOwn(storefrontPaths, entry.pageId) ||
        entry.pageId === "cart" ||
        entry.pageId === "checkout") &&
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
    "item",
    "item-list",
    "item-commerce",
    "customer-menu",
    "customer-login",
    "customer-register",
    "customer-account",
    "customer-cart",
    "customer-checkout",
    "subscription-checkout",
    "market-selector",
  ],
  requiredSlots: {
    login: ["customer-login"],
    register: ["customer-register"],
    account: ["customer-account"],
    ...(storefrontSite.definition.routes.cart
      ? { cart: ["customer-cart"] as const }
      : {}),
    ...(storefrontSite.definition.routes.checkout
      ? { checkout: ["customer-checkout"] as const }
      : {}),
  },
  resources: Object.fromEntries(
    Object.entries(storefrontSite.definition.routes)
      .filter(([, route]) => route.resource)
      .map(([pageId, route]) => [pageId, route.resource!.source])
  ),
} satisfies SiteRequirements
