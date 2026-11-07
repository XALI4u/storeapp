import { seoOrigin } from "@workspace/seo"
export function readSeoConfig(
  env: Readonly<Record<string, string | undefined>>
) {
  const origin = seoOrigin(env.STOREFRONT_URL ?? "")
  if (
    env.STOREFRONT_INDEXING !== "enabled" &&
    env.STOREFRONT_INDEXING !== "disabled"
  )
    throw new Error("INVALID_STOREFRONT_INDEXING")
  return { origin, index: env.STOREFRONT_INDEXING === "enabled" }
}
