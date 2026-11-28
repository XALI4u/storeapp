"use server"
import { headers } from "next/headers"
import { hasLocale } from "@workspace/i18n"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { PriceError, type PriceInput, type PriceView } from "@workspace/commerce/pricing"
import { getAdminAuth } from "@/features/auth/server"
import { getMarketService } from "@/features/markets/server"
import { locales } from "@/i18n/config"
import {
  getPricingService,
  getStorePricingSettings,
  publishPriceChanges,
} from "./server"
export async function browsePrices(
  after: string | null = null,
  offerId: string | null = null
) {
  try {
    return {
      ok: true as const,
      data: await getPricingService().list(after, offerId),
    }
  } catch {
    return { ok: false as const }
  }
}
export type PriceResult = {
  status: "saved" | "failed" | import("@workspace/commerce/pricing").PriceErrorCode
  price?: PriceView
  revalidationPending?: boolean
}
export async function savePrice(
  locale: string,
  id: string | null,
  revision: number | null,
  input: PriceInput
): Promise<PriceResult> {
  if (!hasLocale(locales, locale)) return { status: "invalid" }
  try {
    const service = getPricingService()
    if (id === null && !(await getStorePricingSettings())?.settings)
      return { status: "invalid" }
    const price = await service.save(id, revision, input)
    return {
      status: "saved",
      price,
      revalidationPending: !(await publishPriceChanges()),
    }
  } catch (error) {
    return { status: error instanceof PriceError ? error.code : "failed" }
  }
}
export async function retryPricePublication(): Promise<PriceResult> {
  try {
    await getAdminAuth().requireAccess(await headers(), [C.pricingWrite])
    return {
      status: "saved",
      revalidationPending: !(await publishPriceChanges()),
    }
  } catch {
    return { status: "failed" }
  }
}

export async function openOfferPricing(id: string) {
  try {
    const service = getPricingService()
    const offer = await service.offer(id)
    if (!offer) return { ok: false as const }
    const auth = getAdminAuth()
    const request = await headers()
    const [write, markets, initial] = await Promise.all([
      auth.getAccess(request, [C.pricingWrite]),
      auth.getAccess(request, [C.marketsRead]),
      service.list(null, id),
    ])
    return {
      ok: true as const,
      offer,
      initial,
      canWrite: write.status === "authorized",
      initialMarkets:
        markets.status === "authorized"
          ? await getMarketService().list()
          : null,
    }
  } catch {
    return { ok: false as const }
  }
}
