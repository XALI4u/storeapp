import createMiddleware from "@workspace/i18n/middleware"

import { routing } from "./i18n/routing"

export default createMiddleware(routing)

export const config = {
  // Pages only: exclude service routes, framework assets, and static files.
  matcher: "/((?!(?:api|trpc|_next|_vercel)(?:/|$)|.*\\..*).*)",
}
