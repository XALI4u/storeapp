import "server-only"
import { readDatabaseConfig } from "@workspace/database/config"
import { readRevalidationSecret } from "@workspace/revalidation/server"
export function getStoreDatabaseConfig() {
  return readDatabaseConfig(process.env)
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

export function usesVercelMarketGeolocation() {
  return process.env.VERCEL === "1"
}

export function secureStorefrontCookies() {
  return process.env.NODE_ENV === "production"
}
