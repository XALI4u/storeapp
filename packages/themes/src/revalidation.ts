import "server-only"
import { timingSafeEqual } from "node:crypto"
import { THEME_REVALIDATION_PATH } from "@workspace/theme-contract"
type Environment = Readonly<Record<string, string | undefined>>
export function readRevalidationSecret(env: Environment) {
  const secret = env.THEME_REVALIDATION_SECRET
  // Internal bearer credential: at least 32 random bytes encoded as hex.
  if (!secret || !/^[0-9a-f]{64,}$/i.test(secret))
    throw new Error("INVALID_THEME_REVALIDATION_SECRET")
  return secret
}
export function isRevalidationAuthorized(
  authorization: string | null,
  secret: string
) {
  const actual = Buffer.from(authorization ?? "")
  const expected = Buffer.from(`Bearer ${secret}`)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
export function readRevalidationTarget(env: Environment) {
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
  const timeout = Number(env.THEME_REVALIDATION_TIMEOUT_MS)
  if (!Number.isSafeInteger(timeout) || timeout <= 0)
    throw new Error("INVALID_THEME_REVALIDATION_TIMEOUT")
  return {
    url: new URL(THEME_REVALIDATION_PATH, origin),
    secret: readRevalidationSecret(env),
    timeout,
  }
}
export async function requestThemeRevalidation(
  target: ReturnType<typeof readRevalidationTarget>
) {
  const response = await fetch(target.url, {
    method: "POST",
    headers: { authorization: `Bearer ${target.secret}` },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(target.timeout),
  })
  if (!response.ok) throw new Error("THEME_REVALIDATION_FAILED")
}
