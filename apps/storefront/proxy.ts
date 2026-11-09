import { NextRequest } from "next/server"
import { isCountryCode, marketCountryHeader } from "./features/markets/protocol"
import { usesVercelMarketGeolocation } from "./server/store-config"
import createMiddleware from "@workspace/i18n/middleware"
import { reservedPublicPaths } from "@workspace/themes/site"
import { routing } from "./i18n/routing"
import { site } from "./config/site"
import { localeCookieName } from "./i18n/config"
import { createSiteProxy } from "./features/pages/proxy-routing"

const localize = createMiddleware(routing)

export default createSiteProxy(
  site,
  reservedPublicPaths,
  (request) => {
    const headers = new Headers(request.headers)
    headers.delete(marketCountryHeader)
    const country = usesVercelMarketGeolocation()
      ? headers.get("x-vercel-ip-country")
      : null
    if (isCountryCode(country)) headers.set(marketCountryHeader, country)
    return localize(new NextRequest(request.url, { headers }))
  },
  localeCookieName
)

export const config = {
  // Pages only: exclude service routes, framework assets, and static files.
  matcher:
    "/((?!(?:api|trpc|_next|_vercel|sitemaps)(?:/|$)|(?:favicon\\.ico|sitemap\\.xml|robots\\.txt)$).*)",
}
