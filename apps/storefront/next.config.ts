import type { NextConfig } from "next"
import createNextIntlPlugin from "@workspace/i18n/plugin"

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  transpilePackages: [
    "@workspace/auth",
    "@workspace/ui",
    "@workspace/i18n",
    "@workspace/seo",
    "@workspace/database",
    "@workspace/theme-contract",
    "@workspace/themes",
    "@workspace/custom-themes",
  ],
}

const withNextIntl = createNextIntlPlugin()

export default async function config() {
  const { loadLocalEnvironment } = await import("../../scripts/environment.mjs")
  loadLocalEnvironment("storefront")
  const { syncThemes } = await import("../../scripts/themes.mjs")
  await syncThemes()
  return withNextIntl(nextConfig)
}
