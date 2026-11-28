import { siteHref } from "@/config/site"
import { hostedQuery } from "./sandbox"
import { paymentReturnPath } from "@workspace/themes/site"
import { getPathname } from "@/i18n/navigation"
import type { Locale } from "@/i18n/config"

export function paymentReturnHref(
  locale: Locale,
  kind: "order" | "subscription",
  reference: string
) {
  return getPathname({
    locale,
    href: {
      pathname: paymentReturnPath,
      query: { kind, reference },
    },
  })
}

export function checkoutReceiptHref(locale: Locale, reference: string) {
  return getPathname({
    locale,
    href: siteHref({
      pageId: "checkout",
      locale,
      query: [[hostedQuery, reference]],
    }),
  })
}
