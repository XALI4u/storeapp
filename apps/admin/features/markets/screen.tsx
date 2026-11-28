import { connectDatabase } from "@workspace/database/server"
import { readStorePricing } from "@workspace/commerce/pricing/public"
import { getAuthConfig } from "@/server/auth-config"
import { headers } from "next/headers"
import { NextIntlClientProvider } from "@workspace/i18n"
import { getMessages } from "@workspace/i18n/server"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { getAdminAuth } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { localeInfo } from "@/i18n/config"
import { storefrontLocales } from "@workspace/themes/site"
import { getMarketService } from "./server"
import { MarketEditor } from "./editor"
export async function MarketsScreen() {
  const auth = getAdminAuth(),
    requestHeaders = await headers()
  if (
    (await auth.getAccess(requestHeaders, [C.marketsRead])).status !==
    "authorized"
  )
    return <AccessDenied />
  const canWrite =
      (await auth.getAccess(requestHeaders, [C.marketsWrite])).status ===
      "authorized",
    messages = await getMessages()
  const { db } = await connectDatabase(getAuthConfig().database)
  const pricing = await readStorePricing(db)
  return (
    <NextIntlClientProvider messages={{ Markets: messages.Markets }}>
      <MarketEditor
        initial={await getMarketService().list()}
        canWrite={canWrite}
        pricingCurrency={pricing?.currency ?? null}
        contentLocales={storefrontLocales.map((value) => ({
          value,
          label: localeInfo[value].label,
        }))}
      />
    </NextIntlClientProvider>
  )
}
