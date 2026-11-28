"use server"

import { redirect as externalRedirect } from "next/navigation"
import { hasLocale } from "@workspace/i18n"
import {
  beginSubscription,
  changeSubscriptionRenewal,
  readPendingSubscriptionCheckout,
  readSubscriptionOffer,
  saveSubscriptionCheckout,
  subscriptionIdentifier,
  type SubscriptionRenewalChange,
} from "@workspace/commerce/orders/subscriptions"
import {
  checkoutUrl,
  stripeSubscriptionSessionWindowMs,
} from "@workspace/payments/hosted-checkout"
import { stripeForStore } from "@/features/checkout/stripe"
import { paymentReturnHref } from "@/features/checkout/return-path"
import { getCustomer } from "@/features/auth/server"
import { siteHref } from "@/config/site"
import { getPathname } from "@/i18n/navigation"
import { locales } from "@/i18n/config"
import { getAuthConfig } from "@/server/auth-config"
import { subscriptionDatabase, subscriptionGateway } from "./server"
import type { IdentityAction } from "@workspace/theme-contract/definition"

export async function manageSubscription(
  locale: string,
  id: string,
  change: SubscriptionRenewalChange
) {
  if (!hasLocale(locales, locale)) return false
  const customer = await getCustomer()
  if (!customer) return false
  try {
    const stripe = await stripeForStore()
    if (!stripe) return false
    return await changeSubscriptionRenewal(
      subscriptionDatabase(),
      {
        id,
        accountId: customer.id,
        change,
      },
      stripe.manage
    )
  } catch {
    return false
  }
}

export async function startSubscription(
  locale: string,
  selection: { serviceId: string; planId: string; revision: number } | null,
  _state: unknown,
  _form: FormData
): ReturnType<IdentityAction> {
  if (
    !hasLocale(locales, locale) ||
    !selection ||
    !subscriptionIdentifier(selection.serviceId) ||
    !subscriptionIdentifier(selection.planId) ||
    !Number.isSafeInteger(selection.revision)
  )
    return { error: "invalid" }
  const customer = await getCustomer()
  if (!customer) return { error: "unavailable" }
  let target: string
  try {
    const db = subscriptionDatabase()
    const offer = await readSubscriptionOffer(
      db,
      selection.serviceId,
      selection.planId
    )
    if (!offer || offer.plan.revision !== selection.revision)
      return { error: "invalid" }
    const gateway = await subscriptionGateway(db, offer.plan.price)
    if (!gateway) return { error: "unavailable" }
    const membership = await beginSubscription(db, {
      accountId: customer.id,
      email: customer.email,
      locale,
      ...selection,
      gateway: "stripe",
    })
    if (
      membership.state !== "pending" ||
      membership.providerReference ||
      membership.gateway !== "stripe" ||
      !hasLocale(locales, membership.locale)
    )
      return { error: "unavailable" }
    if (!gateway.supports(membership.price.currency))
      return { error: "unavailable" }
    if (membership.checkout) {
      target = checkoutUrl("stripe", membership.checkout.url)
    } else {
      if (
        Date.now() - membership.createdAt.getTime() >=
        stripeSubscriptionSessionWindowMs
      )
        return { error: "unavailable" }
      const accountPath = getPathname({
        locale: membership.locale,
        href: siteHref({ pageId: "account", locale: membership.locale }),
      })
      const returnPath = membership.dedicatedReturn
        ? paymentReturnHref(membership.locale, "subscription", membership._id)
        : accountPath
      const session = await gateway.subscribe({
        reference: membership._id,
        subscriptionId: membership._id,
        total: membership.price,
        locale: membership.locale,
        description: membership.name,
        email: membership.email,
        returnUrl: new URL(returnPath, getAuthConfig().origin).href,
        ...(membership.dedicatedReturn && {
          cancelUrl: new URL(
            getPathname({
              locale: membership.locale,
              href: siteHref({ pageId: "checkout", locale: membership.locale }),
            }),
            getAuthConfig().origin
          ).href,
        }),
      })
      if (!session) return { error: "unavailable" }
      const checkout = await saveSubscriptionCheckout(
        db,
        membership._id,
        "stripe",
        session
      )
      if (!checkout) return { error: "unavailable" }
      target = checkoutUrl("stripe", checkout.url)
    }
  } catch {
    return { error: "unavailable" }
  }
  externalRedirect(target)
}

export async function startSelectedSubscription(
  locale: string,
  state: unknown,
  form: FormData
): ReturnType<IdentityAction> {
  if (!(form instanceof FormData)) return { error: "invalid" }
  const serviceId = form.get("serviceId")
  const planId = form.get("planId")
  const revision = form.get("revision")
  if (
    !subscriptionIdentifier(serviceId) ||
    !subscriptionIdentifier(planId) ||
    typeof revision !== "string" ||
    !/^\d+$/.test(revision)
  )
    return { error: "invalid" }
  return startSubscription(
    locale,
    { serviceId, planId, revision: Number(revision) },
    state,
    form
  )
}

export async function resumeSubscriptionPayment(
  id: string
): ReturnType<IdentityAction> {
  if (!subscriptionIdentifier(id)) return { error: "invalid" }
  const customer = await getCustomer()
  if (!customer) return { error: "unavailable" }
  let target: string
  try {
    const checkout = await readPendingSubscriptionCheckout(
      subscriptionDatabase(),
      customer.id,
      id
    )
    if (!checkout) return { error: "unavailable" }
    target = checkoutUrl("stripe", checkout.url)
  } catch {
    return { error: "unavailable" }
  }
  externalRedirect(target)
}
