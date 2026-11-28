import "server-only"

import type {
  CheckoutPresentation,
  CheckoutActions,
} from "@workspace/theme-contract/definition"
import { getTranslations } from "@workspace/i18n/server"
import { redirect } from "next/navigation"
import { getDatabase } from "@workspace/database/server"
import { readPublicMarketByCountry } from "@workspace/commerce/markets/public"
import { readShippingSettings } from "@workspace/shipping/settings"
import { formatMoney } from "@workspace/commerce/money"
import { digitalStorageReady } from "@workspace/storage/digital"
import { locales, type Locale } from "@/i18n/config"
import { getCustomer } from "@/features/auth/server"
import {
  startThemeCheckout,
  quoteThemeCheckout,
} from "@/features/checkout/actions"
import { hostedGateways } from "@/features/checkout/hosted"
import type { HostedProvider } from "@workspace/payments/hosted-checkout"
import { paymentGateways } from "@workspace/payments/gateways"
import { paymentReturnHref } from "@/features/checkout/return-path"
import { downloadPresentation } from "@/features/checkout/downloads"
import {
  moyasarReference,
  sandboxCheckout,
  hostedReference,
  sandboxOrders,
  sandboxPaymentMethods,
  sandboxTotal,
} from "@/features/checkout/sandbox"
import {
  readCartPresentation,
  checkoutSimulationEnabled,
} from "@/features/cart/server"
import {
  mutateCart,
  readCart,
  simulateThemeCheckout,
} from "@/features/cart/actions"

export async function checkoutPresentation(
  locale: Locale,
  paymentReference: unknown
): Promise<{ data: CheckoutPresentation; actions: CheckoutActions }> {
  const actions = {
    mutate: mutateCart.bind(null, locale),
    read: readCart.bind(null, locale),
  }
  const config = sandboxCheckout()
  const paymentLabels = await getTranslations({
    locale,
    namespace: "MoyasarCheckout",
  })
  if (
    config &&
    typeof paymentReference === "string" &&
    (moyasarReference.test(paymentReference) ||
      hostedReference.test(paymentReference))
  ) {
    const customer = await getCustomer()
    const order =
      customer &&
      (await sandboxOrders(config).checkoutOrder(
        customer.id,
        undefined,
        paymentReference
      ))
    if (order?.status === "awaiting-payment")
      redirect(paymentReturnHref(locale, "order", paymentReference))
    if (order) {
      const receipt = {
        reference: paymentReference,
        status: order.status,
        total: formatMoney(order.snapshot.total, locale),
        downloads:
          order.status === "paid" &&
          order.snapshot.lines.some((line) => line.mode === "digital")
            ? await downloadPresentation(order.accountId, locale, {
                orderId: order._id,
              })
            : undefined,
      }
      const { cart } = await readCartPresentation(locale)
      return { data: { ...cart, receipt }, actions }
    }
  }
  if (paymentReference !== undefined) {
    const { cart } = await readCartPresentation(locale)
    return {
      data: { ...cart, notice: paymentLabels("receiptUnavailable") },
      actions,
    }
  }
  const {
    cart: initial,
    subtotal,
    requiresShipping,
    hasDigital,
  } = await readCartPresentation(locale)
  const options =
    config && initial.status === "authenticated"
      ? await sandboxPaymentMethods(config)
      : null
  const db =
    config && initial.status === "authenticated" && requiresShipping
      ? getDatabase(config.database).db
      : null
  const shipping = db ? (await readShippingSettings(db)).settings : null
  const useOto = shipping?.providers?.oto?.enabled
  const digitalOnly = Boolean(subtotal && !requiresShipping)
  if (requiresShipping && hasDigital)
    return { data: { ...initial, notice: paymentLabels("mixedCart") }, actions }
  const total =
    config &&
    !useOto &&
    subtotal &&
    (!digitalOnly || digitalStorageReady(process.env))
      ? sandboxTotal(subtotal, {
          tax: config.tax,
          shipping: digitalOnly ? undefined : config.shipping,
        })
      : null
  const otoLabels = useOto
    ? await getTranslations({ locale, namespace: "OtoCheckout" })
    : null
  const country =
    initial.status === "authenticated" ? initial.market?.country : null
  const originCountry = shipping?.origin?.country
  const hosted =
    config && country
      ? (Object.keys(
          await hostedGateways(config, country, Boolean(useOto))
        ) as HostedProvider[])
      : []
  const displayCountry = (code: string) =>
    new Intl.DisplayNames(locale, { type: "region" }).of(code) ?? code
  const checkoutRestriction =
    db &&
    config &&
    otoLabels &&
    country &&
    originCountry &&
    country !== originCountry
      ? {
          message: otoLabels("countryMismatch", {
            destination: displayCountry(country),
            supported: displayCountry(originCountry),
          }),
          market: await readPublicMarketByCountry(
            db,
            originCountry,
            locale,
            locales
          ),
          currency: config.tax.currency,
          changeLabel: otoLabels("switchCountry", {
            country: displayCountry(originCountry),
          }),
        }
      : undefined
  const payment =
    !checkoutRestriction &&
    config &&
    options &&
    (total || (otoLabels && country))
      ? ({
          delivery: digitalOnly ? "none" : useOto ? "quote" : "address",
          providers: [
            ...(options.methods.length ? ["moyasar" as const] : []),
            ...hosted,
          ].map((id) => ({
            id,
            contactFields: paymentGateways[id].checkout.buyer?.fields ?? [],
          })),
          ...(total && {
            total: formatMoney(total, locale),
            reviewedMinor: total.minor,
            ...(!digitalOnly &&
              config.shipping && {
                shipping: formatMoney(config.shipping, locale),
              }),
          }),
          tax: formatMoney(config.tax, locale),
          country: useOto && country ? displayCountry(country) : undefined,
        } as const)
      : undefined

  return {
    data: { ...initial, restriction: checkoutRestriction, payment },
    actions: {
      ...actions,
      begin: payment && startThemeCheckout.bind(null, locale),
      quote:
        payment?.delivery === "quote"
          ? quoteThemeCheckout.bind(null, locale)
          : undefined,
      simulate:
        !config && checkoutSimulationEnabled()
          ? simulateThemeCheckout.bind(null, locale)
          : undefined,
    },
  }
}
