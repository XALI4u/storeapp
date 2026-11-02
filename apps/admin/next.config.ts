import type { NextConfig } from "next"
import createNextIntlPlugin from "@workspace/i18n/plugin"

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  transpilePackages: [
    "@workspace/ui",
    "@workspace/i18n",
    "@workspace/auth",
    "@workspace/database",
    "@workspace/theme-contract",
    "@workspace/themes",
  ],
}

const withNextIntl = createNextIntlPlugin()

export default withNextIntl(nextConfig)
