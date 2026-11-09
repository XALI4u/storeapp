export const marketPreferenceCookie = "storeapp-market"
export const marketCountryHeader = "x-storeapp-market-country"
export const isCountryCode = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Z]{2}$/.test(value)

export function marketProxyHeaders(incoming: Headers, onVercel: boolean) {
  const headers = new Headers(incoming)
  headers.delete(marketCountryHeader)
  const country = onVercel ? headers.get("x-vercel-ip-country") : null
  if (isCountryCode(country)) headers.set(marketCountryHeader, country)
  return headers
}
