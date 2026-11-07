export function readSeoConfig(
  env: Readonly<Record<string, string | undefined>>
) {
  let origin: URL
  try {
    origin = new URL(env.STOREFRONT_URL ?? "")
  } catch {
    throw new Error("INVALID_STOREFRONT_URL")
  }
  if (
    !["https:", "http:"].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash
  )
    throw new Error("INVALID_STOREFRONT_URL")
  if (
    env.STOREFRONT_INDEXING !== "enabled" &&
    env.STOREFRONT_INDEXING !== "disabled"
  )
    throw new Error("INVALID_STOREFRONT_INDEXING")
  return { origin: origin.origin, index: env.STOREFRONT_INDEXING === "enabled" }
}
