import "server-only"
import { cacheLife } from "next/cache"
import { fetchDisplayRate } from "./display-fx-rate"

export { formatEstimate } from "./display-fx-rate"

export async function displayRate(base: string, quote: string) {
  "use cache"
  cacheLife("hours")
  return fetchDisplayRate(base, quote, Date.now())
}
