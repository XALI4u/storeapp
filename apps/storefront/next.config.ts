import type { NextConfig } from "next"
import createNextIntlPlugin from "@workspace/i18n/plugin"
import { checkThemeSources } from "../../scripts/check-themes.mjs"

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  transpilePackages: [
    "@workspace/ui",
    "@workspace/i18n",
    "@workspace/database",
    "@workspace/theme-contract",
    "@workspace/themes",
    "@workspace/custom-themes",
  ],
}

const withNextIntl = createNextIntlPlugin()

export default async function config() {
  await checkThemeSources()
  return withNextIntl(nextConfig)
}
