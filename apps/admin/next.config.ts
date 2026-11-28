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
    "@workspace/storage",
    "@workspace/theme-contract",
    "@workspace/themes",
  ],
}

const withNextIntl = createNextIntlPlugin()

export default async function config() {
  const { loadLocalEnvironment } = await import("../../scripts/environment.mjs")
  loadLocalEnvironment("admin")
  const { syncThemes } = await import("../../scripts/themes.mjs")
  await syncThemes()
  return withNextIntl(nextConfig)
}
