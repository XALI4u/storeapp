"use server"

import { isGateway, paymentGateways, type GatewayId } from "@workspace/payments/gateways"
import { randomUUID } from "node:crypto"
import { hasLocale } from "@workspace/i18n"
import { getTranslations } from "@workspace/i18n/server"
import { CART_LIMITS, CartError } from "@workspace/commerce/carts"
import { readCheckoutMerchandise } from "@workspace/commerce/catalog/offers/references"
import { getDatabase } from "@workspace/database/server"
import { formatMoney, moneyFromMinor } from "@workspace/commerce/money"
import { PaymentReferenceNotFound } from "@workspace/payments"
import { digitalStorageReady } from "@workspace/storage/digital"
import {
  checkoutUrl,
  type HostedInput,
} from "@workspace/payments/hosted-checkout"
import {
  readShippingAddress,
  readShippingSettings,
  ShippingSettingsError,
  validateShippingAddress,
} from "@workspace/shipping/settings"
import { siteHref } from "@/config/site"
import { getPathname } from "@/i18n/navigation"
import { locales } from "@/i18n/config"
import { getAuthConfig } from "@/server/auth-config"
import { getCustomer } from "@/features/auth/server"
import { cartService } from "@/features/cart/server"
import {
  moyasarQuery,
  moyasarReference,
  moyasarSandbox,
  sandboxCheckout,
  hostedQuery,
  sandboxOrders,
  sandboxPaymentMethods,
  sandboxTotal,
} from "./sandbox"
import { hostedGateways, hostedReader } from "./hosted"
import { paymentReturnHref } from "./return-path"
import { digitalFilesAvailable } from "./file-storage"
import {
  checkoutShipping,
  CheckoutShippingError,
  readCheckoutShippingQuote,
  saveCheckoutShippingQuote,
  type OtoSelection,
} from "./shipping"

export async function requestOtoQuote(
  locale: string,
  revision: number,
  form: FormData
) {
  const config = sandboxCheckout()
  if (!config || !hasLocale(locales, locale))
    return { status: "shippingUnavailable" } as const
  const customer = await getCustomer()
  if (!customer) return { status: "unauthenticated" } as const
  try {
    const { client, db } = getDatabase(config.database)
    const cart = await client.withSession((session) =>
      session.withTransaction(() =>
        cartService().checkoutQuote(locale, revision, session, false)
      )
    )
    const address = readShippingAddress(form, cart.market.country)
    if (cart.lines.some((line) => line.mode === "digital"))
      return { status: "shippingUnavailable" } as const
    const context = await checkoutShipping(
      config,
      customer.id,
      cart,
      revision,
      address,
      await readShippingSettings(db)
    )
    const quote = await context.service.quote(context.shipment)
    const options = quote.rates.flatMap(
      ({ optionId, carrier, serviceName, cost }) => {
        const total = sandboxTotal(cart.subtotal, {
          shipping: cost,
          tax: config.tax,
        })
        return total
          ? [
              {
                optionId,
                carrier,
                serviceName,
                shipping: formatMoney(cost, locale),
                total: formatMoney(total, locale),
                reviewedMinor: total.minor,
              },
            ]
          : []
      }
    )
    if (!options.length) return { status: "shippingEmpty" } as const
    const id = randomUUID()
    await saveCheckoutShippingQuote(config, customer.id, {
      id,
      country: address.country,
      quote,
    })
    return { status: "shippingOptions", id, options } as const
  } catch (error) {
    if (
      error instanceof CartError ||
      error instanceof CheckoutShippingError ||
      error instanceof ShippingSettingsError
    )
      return { status: error.code } as const
    if (error instanceof Error && error.name === "TimeoutError")
      return { status: "shippingTimeout" } as const
    return { status: "shippingUnavailable" } as const
  }
}

export async function beginCheckout(
  locale: string,
  reviewedMinor: string,
  revision: number,
  address: string | OtoSelection | null,
  provider: GatewayId,
  buyer?: HostedInput["contact"]
) {
  const config = sandboxCheckout()
  if (!config || !hasLocale(locales, locale))
    return { status: "unavailable" } as const
  if (!isGateway(provider)) return { status: "invalid" } as const
  if (
    (address !== null &&
      (typeof address === "string"
        ? !address.trim() || address.length > CART_LIMITS.deliveryAddressLength
        : !address ||
          typeof address.quoteId !== "string" ||
          !moyasarReference.test(address.quoteId) ||
          typeof address.optionId !== "string" ||
          !/^\d{1,16}$/.test(address.optionId))) ||
    !Number.isSafeInteger(revision) ||
    revision < 0
  )
    return { status: "invalid" } as const
  const customer = await getCustomer()
  if (!customer) return { status: "unauthenticated" } as const
  try {
    const { db } = getDatabase(config.database)
    const settings = address !== null ? await readShippingSettings(db) : null
    const useOto = settings?.settings?.providers?.oto?.enabled === true
    if (address !== null && useOto !== (typeof address !== "string"))
      return { status: "shippingUnavailable" } as const
    const saved =
      address === null || typeof address === "string"
        ? null
        : await readCheckoutShippingQuote(config, customer.id, address.quoteId)
    if (address !== null && typeof address !== "string" && !saved)
      return { status: "shippingExpired" } as const
    const structuredAddress =
      saved && address !== null && typeof address !== "string"
        ? validateShippingAddress({
            ...address.address,
            country: saved.country,
          })
        : null
    const destination = structuredAddress
      ? JSON.stringify(structuredAddress)
      : typeof address === "string"
        ? address.trim()
        : undefined
    const shippingOption =
      address === null
        ? undefined
        : typeof address === "string"
          ? { provider: "sandbox", optionId: "configured-test-quote" }
          : { provider: "oto", optionId: address.optionId }
    const moyasar = provider === "moyasar" ? await moyasarSandbox(config) : null
    const options = await sandboxPaymentMethods(config, moyasar)
    const hosted =
      provider !== "moyasar"
        ? (
            await hostedGateways(
              config,
              structuredAddress?.country ?? "",
              Boolean(structuredAddress)
            )
          )[provider]
        : null
    if (provider === "moyasar" ? !moyasar || !options.methods.length : !hosted)
      return { status: "unavailable" } as const
    const buyerRequirements = paymentGateways[provider].checkout.buyer
    const text = (value: unknown) =>
      typeof value === "string" &&
      value.trim().length > 0 &&
      value.length <= 120 &&
      !/\p{Cc}/u.test(value)
        ? value.trim()
        : ""
    const contact = buyerRequirements
      ? {
          firstName: text(buyer?.firstName),
          lastName: text(buyer?.lastName),
          phone: text(buyer?.phone),
          region: text(buyer?.region),
          addressLine2: text(buyer?.addressLine2),
        }
      : undefined
    if (
      buyerRequirements &&
      (!structuredAddress ||
        !contact ||
        buyerRequirements.fields.some((field) => !contact[field]) ||
        !/^\+[1-9]\d{7,14}$/.test(contact.phone))
    )
      return { status: "invalid" } as const
    const orders = sandboxOrders(config)
    const total = moneyFromMinor(reviewedMinor, config.tax.currency)
    if (
      provider === "moyasar" &&
      (BigInt(total.minor) < 100n ||
        BigInt(total.minor) > BigInt(Number.MAX_SAFE_INTEGER))
    )
      return { status: "unavailable" } as const
    const startOrder = () => orders.startCheckout(customer.id, provider, {
      revision,
      locale,
      destination,
      shippingOption,
      total,
      async quote(session) {
        const quote = await cartService().checkoutQuote(
          locale,
          revision,
          session
        )
        const digital = quote.lines.every((line) => line.mode === "digital")
        if (
          (!digital && quote.lines.some((line) => line.mode === "digital")) ||
          digital !== (address === null)
        )
          throw new CartError("unavailable")
        if (digital && !digitalStorageReady(process.env))
          throw new CartError("unavailable")
        let shipping
        if (saved && structuredAddress && shippingOption && destination) {
          const currentSettings = await readShippingSettings(db, session)
          const { service, shipment, origin } = await checkoutShipping(
            config,
            customer.id,
            quote,
            revision,
            structuredAddress,
            currentSettings,
            session
          )
          let rate
          try {
            rate = service.select(saved.quote, shipment, shippingOption)
          } catch {
            throw new CheckoutShippingError("shippingExpired")
          }
          shipping = {
            ...shippingOption,
            destination,
            address: structuredAddress,
            amount: rate.cost,
            origin,
            parcel: shipment.parcel,
            carrier: rate.carrier,
            ...(rate.serviceName ? { serviceName: rate.serviceName } : {}),
            carrierCost: rate.cost,
          }
        } else if (!digital && shippingOption && destination) {
          const currentSettings = await readShippingSettings(db, session)
          if (
            currentSettings.settings?.providers?.oto?.enabled ||
            !config.shipping
          )
            throw new CheckoutShippingError("shippingUnavailable")
          shipping = {
            ...shippingOption,
            destination,
            amount: config.shipping,
          }
        }
        const currentTotal = sandboxTotal(quote.subtotal, {
          shipping: shipping?.amount,
          tax: config.tax,
        })
        if (!currentTotal) throw new CartError("unavailable")
        if (currentTotal.minor !== total.minor) throw new CartError("conflict")
        const lines = buyerRequirements
          ? await readCheckoutMerchandise(db, quote.lines, locale, session)
          : quote.lines
        if (
          buyerRequirements &&
          (!lines.some((line) => line.mode === "ready") ||
            lines.some((line) =>
              !(buyerRequirements.lineField in line)
            ))
        )
          throw new CartError("unavailable")
        return {
          cartId: quote.cartId,
          snapshot: {
            marketId: quote.market.id,
            country: quote.market.country,
            taxPolicy: quote.market.taxPolicy,
            lines,
            ...(shipping && { shipping }),
            taxAdjustment: config.tax,
            adjustments: "sandbox",
            total: currentTotal,
          },
        }
      },
    })
    let order = await startOrder()
    const ended = (row: typeof order) =>
      row.status !== "awaiting-payment" ||
      (row.holdUntil !== null && row.holdUntil.getTime() <= Date.now())
    if (!order.checkout) return { status: "failed" } as const
    const sameAttempt = () => order.provider === provider && order.checkout?.revision === revision
    if (!ended(order) && order.paymentReference &&
      order.snapshot.lines.every(({ mode }) => mode === "digital")) {
      const reference = order.paymentReference
      const reconcile = async (reader: Parameters<typeof orders.reconcilePayment>[0]) =>
        orders.reconcilePayment(reader, reference).catch((error: unknown) => {
          if (error instanceof PaymentReferenceNotFound) return "awaiting-payment"
          throw error
        })
      let status
      if (order.provider === "moyasar" && !sameAttempt()) {
        const previous = await moyasarSandbox(config)
        if (!previous) return { status: "checkoutInProgress" } as const
        const state = await orders.closeDigitalMoyasarCheckout(customer.id, reference, (id, total) =>
          previous.gateway.checkoutIntentState(id, {
            amount: Number(total.minor), currency: total.currency,
          }, true)
        )
        if (state === "closed") status = "expired"
        else if (state === "fulfilled") status = await reconcile(previous.gateway.reader)
      } else if (order.provider === "stripe") {
        const reader = await hostedReader(order.provider)
        if (reader) status = await reconcile(reader)
      }
      if (status === "paid" || status === "needs-settlement") {
        return {
          status: "receipt",
          returnPath: paymentReturnHref(locale, "order", order.checkout.returnReference ?? reference),
        } as const
      }
      if (status === "expired" || status === "payment-failed") {
        if (order.checkout.revision === revision) return { status: "conflict" } as const
        order = await startOrder()
      }
    }
    if (!order.checkout || !sameAttempt())
      return { status: ended(order) ? "conflict" : "checkoutInProgress" } as const
    const reference = order.checkout?.returnReference ?? order.paymentReference
    if (!reference) return { status: "failed" } as const
    const orderLocale = hasLocale(locales, order.checkout.locale)
      ? order.checkout.locale
      : locale
    const href = getPathname({
      locale: orderLocale,
      href: siteHref({ pageId: "checkout", locale: orderLocale }),
    })
    const returnUrl = new URL(href, getAuthConfig().origin)
    returnUrl.searchParams.set(
      order.provider === "moyasar" ? moyasarQuery : hostedQuery,
      reference
    )
    const confirmation = paymentReturnHref(orderLocale, "order", reference)
    // In-flight requests must keep their original provider parameters on retry.
    const callbackUrl = order.checkout.dedicatedReturn
      ? new URL(confirmation, getAuthConfig().origin).href : returnUrl.href
    const receipt = {
      status: "receipt",
      returnPath: confirmation,
    } as const
    const completed = (row: typeof order) =>
      row.status === "paid" || row.status === "needs-settlement"
        ? receipt
        : ({ status: "conflict" } as const)
    if (ended(order)) return completed(order)
    const t = await getTranslations({ locale, namespace: "MoyasarCheckout" })
    const description = t("description", { reference })
    const files = order.snapshot.lines.flatMap((line) =>
      line.digitalFile ? [line.digitalFile] : []
    )
    if (files.length && !(await digitalFilesAvailable(files)))
      return { status: "unavailable" } as const
    if (provider !== "moyasar" && hosted) {
      const existing = order.checkout.hostedUrl
      if (existing)
        return {
          status: "hosted",
          url: checkoutUrl(provider, existing),
        } as const
      const claimed = await orders.claimHostedCheckout(order._id, provider)
      if (!claimed) {
        const current = await orders.checkoutOrder(customer.id, provider, reference)
        if (!current) return { status: "failed" } as const
        if (ended(current)) return completed(current)
        return current.checkout?.hostedUrl
          ? ({ status: "hosted", url: checkoutUrl(provider, current.checkout.hostedUrl) } as const)
          : ({ status: "checkoutPreparing" } as const)
      }
      if (ended(claimed)) return completed(claimed)
      const session = await hosted({
        reference,
        description,
        locale,
        returnUrl: callbackUrl,
        email: customer.email,
        contact,
        address: order.snapshot.shipping?.address,
        ...(buyerRequirements?.history && {
          risk: {
            registeredAt: new Date(customer.createdAt),
            ...(await orders.paidCheckoutHistory(customer.id)),
          },
        }),
        lines: order.snapshot.lines,
        total: order.snapshot.total,
        shipping: order.snapshot.shipping?.amount,
        tax: order.snapshot.taxAdjustment,
      })
      if (!session) {
        await orders.rejectHostedCheckout(order._id, provider)
        return { status: "unavailable" } as const
      }
      const saved = await orders.saveHostedCheckout(
        order._id,
        provider,
        session.reference,
        session.url
      )
      if (!saved) return { status: "checkoutPreparing" } as const
      if (ended(saved)) return completed(saved)
      return { status: "hosted", url: checkoutUrl(provider, session.url) } as const
    }
    if (!moyasar) return { status: "unavailable" } as const
    const amount = Number(order.snapshot.total.minor)
    const currency = order.snapshot.total.currency
    const input = { amount, currency, callbackUrl }
    let intent
    if (order.checkout.intentId) {
      intent = await moyasar.gateway.fetchIntent(order.checkout.intentId, input)
    } else {
      const proposed = await moyasar.gateway.createIntent({
        ...input,
        description,
      })
      // Only the selected intent is exposed. Concurrent provider creations cannot both be used.
      const saved = await orders.saveCheckoutIntent(order._id, proposed.id)
      if (!saved) return { status: "failed" } as const
      if (ended(saved)) return completed(saved)
      if (!saved.checkout?.intentId) return { status: "checkoutPreparing" } as const
      order = saved
      intent =
        saved.checkout.intentId === proposed.id
          ? proposed
          : await moyasar.gateway.fetchIntent(saved.checkout.intentId, input)
    }
    if (ended(order)) return completed(order)
    if (!intent.open) {
      if (intent.status === "fulfilled") return receipt
      if (order.snapshot.lines.every(({ mode }) => mode === "digital")) {
        const state = await orders.closeDigitalMoyasarCheckout(
          customer.id, reference, async (id) => id === intent.id ? "closed" : "open"
        )
        return { status: state === "closed" ? "conflict" : "checkoutInProgress" } as const
      }
      return { status: "conflict" } as const
    }
    return {
      status: "ready",
      reference,
      amount,
      currency,
      description,
      callbackUrl,
      returnPath: receipt.returnPath,
      publishableKey: moyasar.publishableKey,
      options,
      intent: { id: intent.id, clientSecret: intent.clientSecret },
    } as const
  } catch (error) {
    if (
      error instanceof CartError ||
      error instanceof CheckoutShippingError ||
      error instanceof ShippingSettingsError
    )
      return { status: error.code }
    if (error instanceof Error && error.message === "ORDER_OPERATION_CONFLICT")
      return { status: "conflict" } as const
    if (
      error instanceof Error &&
      error.name === "InventoryError" &&
      "code" in error &&
      error.code === "unavailable"
    )
      return { status: "stockUnavailable" } as const
    return { status: "failed" } as const
  }
}

export async function startThemeCheckout(
  ...args: Parameters<typeof beginCheckout>
): Promise<import("@workspace/theme-contract/definition").CheckoutStart> {
  const result = await beginCheckout(...args)
  return result.status === "ready" || result.status === "hosted" || result.status === "receipt"
    ? result : { status: "error", code: result.status }
}

export async function quoteThemeCheckout(
  ...args: Parameters<typeof requestOtoQuote>
): Promise<import("@workspace/theme-contract/definition").CheckoutQuote> {
  const result = await requestOtoQuote(...args)
  return result.status === "shippingOptions" ? result : { status: "error", code: result.status }
}
