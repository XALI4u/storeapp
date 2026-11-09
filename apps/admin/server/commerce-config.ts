import "server-only"
import { readRevalidationTarget } from "@workspace/revalidation/server"

export const getMarketRevalidationTarget = () =>
  readRevalidationTarget(process.env, "/api/markets/revalidate")

export const getPriceRevalidationTarget = () =>
  readRevalidationTarget(process.env, "/api/pricing/revalidate")
