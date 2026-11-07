import createMiddleware from "@workspace/i18n/middleware"
import { reservedPublicPaths } from "@workspace/themes/site"
import { routing } from "./i18n/routing"
import { site } from "./config/site"
import { localeCookieName } from "./i18n/config"
import { createSiteProxy } from "./features/pages/proxy-routing"

export default createSiteProxy(
  site,
  reservedPublicPaths,
  createMiddleware(routing),
  localeCookieName
)

export const config = {
  // Pages only: exclude service routes, framework assets, and static files.
  matcher:
    "/((?!(?:api|trpc|_next|_vercel|sitemaps)(?:/|$)|(?:favicon\\.ico|sitemap\\.xml|robots\\.txt)$).*)",
}
