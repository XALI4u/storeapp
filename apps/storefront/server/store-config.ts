import "server-only"
import { validateDatabaseConfig } from "@workspace/database/config"
import { readRevalidationSecret } from "@workspace/themes/revalidation"
export function getStoreDatabaseConfig() {
  return validateDatabaseConfig({
    uri: process.env.MONGODB_URI ?? "",
    name: process.env.MONGODB_DATABASE ?? "",
  })
}
export function getRevalidationSecret() {
  return readRevalidationSecret(process.env)
}

export function getMediaOrigin() {
  const value = process.env.ADMIN_URL
  const origin = value && URL.canParse(value) ? new URL(value) : null
  if (
    !origin ||
    !["http:", "https:"].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash
  )
    throw new Error("INVALID_MEDIA_ADMIN_URL")
  return origin.origin
}
