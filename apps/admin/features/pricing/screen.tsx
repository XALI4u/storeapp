import { headers } from "next/headers"
import { notFound } from "next/navigation"
import { NextIntlClientProvider } from "@workspace/i18n"
import { getMessages } from "@workspace/i18n/server"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { PriceError } from "@workspace/commerce/pricing"
import { getAdminAuth } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { getMarketService } from "@/features/markets/server"
import { getPricingService } from "./server"
import { PricingEditor } from "./editor"
export async function PricingScreen({
  searchParams,
}: {
  searchParams: Promise<{ offer?: string; after?: string }>
}) {
  const auth = getAdminAuth(),
    requestHeaders = await headers()
  if (
    (await auth.getAccess(requestHeaders, [C.pricingRead])).status !==
    "authorized"
  )
    return <AccessDenied />
  const query = await searchParams,
    service = getPricingService()
  let offer: Awaited<ReturnType<typeof service.offer>>
  try {
    offer =
      typeof query.offer === "string" ? await service.offer(query.offer) : null
  } catch (error) {
    if (error instanceof PriceError && error.code === "invalid") notFound()
    throw error
  }
  if (query.offer && !offer) notFound()
  const initial = await service.list(
      typeof query.after === "string" ? query.after : null
    ),
    canWrite =
      (await auth.getAccess(requestHeaders, [C.pricingWrite])).status ===
      "authorized",
    canMarkets =
      (await auth.getAccess(requestHeaders, [C.marketsRead])).status ===
      "authorized",
    messages = await getMessages()
  return (
    <NextIntlClientProvider messages={{ Pricing: messages.Pricing }}>
      <PricingEditor
        initial={initial}
        offer={offer}
        initialMarkets={canMarkets ? await getMarketService().list() : null}
        canWrite={canWrite}
      />
    </NextIntlClientProvider>
  )
}
