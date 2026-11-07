import "server-only"
import { timingSafeEqual } from "node:crypto"
type Environment = Readonly<Record<string, string | undefined>>

/** Keep deployed THEME_* credential names as the existing connector contract. */
export function readRevalidationSecret(env: Environment) {
  const secret = env.THEME_REVALIDATION_SECRET
  if (!secret || !/^[0-9a-f]{64,}$/i.test(secret))
    throw new Error("INVALID_THEME_REVALIDATION_SECRET")
  return secret
}
export function isRevalidationAuthorized(
  authorization: string | null,
  secret: string
) {
  const actual = Buffer.from(authorization ?? ""),
    expected = Buffer.from(`Bearer ${secret}`)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
export function readRevalidationTarget(env: Environment, path: string) {
  const origin = new URL(env.STOREFRONT_URL ?? "")
  if (
    !["https:", "http:"].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash ||
    (env.NODE_ENV === "production" && origin.protocol !== "https:")
  )
    throw new Error("INVALID_STOREFRONT_URL")
  const target = new URL(path, origin)
  if (
    !path.startsWith("/api/") ||
    target.origin !== origin.origin ||
    target.search ||
    target.hash
  )
    throw new Error("INVALID_REVALIDATION_PATH")
  const timeout = Number(env.THEME_REVALIDATION_TIMEOUT_MS)
  if (!Number.isSafeInteger(timeout) || timeout <= 0)
    throw new Error("INVALID_THEME_REVALIDATION_TIMEOUT")
  return { url: target, secret: readRevalidationSecret(env), timeout }
}
export async function requestRevalidation(
  target: ReturnType<typeof readRevalidationTarget>
) {
  const response = await fetch(target.url, {
    method: "POST",
    headers: { authorization: `Bearer ${target.secret}` },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(target.timeout),
  })
  if (!response.ok) throw new Error("STOREFRONT_REVALIDATION_FAILED")
}
