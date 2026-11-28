"use server"
import { headers } from "next/headers"
import { hasLocale } from "@workspace/i18n"
import { MarketError, type MarketView } from "@workspace/commerce/markets"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { getAdminAuth } from "@/features/auth/server"
import { locales } from "@/i18n/config"
import { getMarketService, publishMarketChanges } from "./server"
export async function browseMarkets(after: string | null = null) {
  try {
    return { ok: true as const, data: await getMarketService().list(after) }
  } catch {
    return { ok: false as const }
  }
}
export type MarketResult = {
  status: "saved" | "failed" | import("@workspace/commerce/markets").MarketErrorCode
  market?: MarketView
  revalidationPending?: boolean
}
export async function saveMarket(
  locale: string,
  id: string | null,
  revision: number | null,
  input: unknown
): Promise<MarketResult> {
  if (!hasLocale(locales, locale)) return { status: "invalid" }
  try {
    const market = await getMarketService().save(id, revision, input)
    return {
      status: "saved",
      market,
      revalidationPending: !(await publishMarketChanges()),
    }
  } catch (error) {
    return { status: error instanceof MarketError ? error.code : "failed" }
  }
}
export async function retryMarketPublication(): Promise<MarketResult> {
  try {
    await getAdminAuth().requireAccess(await headers(), [C.marketsWrite])
    return {
      status: "saved",
      revalidationPending: !(await publishMarketChanges()),
    }
  } catch {
    return { status: "failed" }
  }
}

export async function readMarket(id: string) {
  try {
    return { ok: true as const, data: await getMarketService().get(id) }
  } catch {
    return { ok: false as const }
  }
}
