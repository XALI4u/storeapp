import "server-only"

import { connection } from "next/server"
import { readStoreTimeZone } from "@workspace/database/store"
import { getTranslations } from "@workspace/i18n/server"
import { paymentReturnHref } from "@/features/checkout/return-path"
import { getDatabase } from "@workspace/database/server"
import { formatMoney, type Money } from "@workspace/commerce/money"
import {
  listPublishedSubscriptionServices,
  readCustomerSubscriptions,
  readCustomerSubscriptionDetails,
  subscriptionDisplayState,
  subscriptionRenewalChanges,
} from "@workspace/commerce/orders/subscriptions"
import { readPaymentSettings } from "@workspace/payments/settings"
import type {
  RequestData,
  SubscriptionAccountEntry,
} from "@workspace/theme-contract/definition"
import { stripeForStore } from "@/features/checkout/stripe"
import { getStoreDatabaseConfig } from "@/server/store-config"
import type { Locale } from "@/i18n/config"

export function subscriptionDatabase(): ReturnType<typeof getDatabase>["db"] {
  return getDatabase(getStoreDatabaseConfig()).db
}

export async function subscriptionGateway(
  db: ReturnType<typeof subscriptionDatabase>,
  price: Money
) {
  const stripe = await enabledSubscriptionGateway(db)
  return stripe?.supports(price.currency) ? stripe : null
}

async function enabledSubscriptionGateway(
  db: ReturnType<typeof subscriptionDatabase>
) {
  const { settings } = await readPaymentSettings(db)
  if (
    settings?.primary?.gateway !== "stripe" ||
    !settings.primary.methods.includes("cards")
  )
    return null
  return stripeForStore()
}

export async function subscriptionCheckoutView(
  locale: Locale,
  accountId?: string
) {
  await connection()
  const db = subscriptionDatabase()
  const [catalog, memberships, stripe] = await Promise.all([
    listPublishedSubscriptionServices(db, locale),
    accountId ? readCustomerSubscriptions(db, accountId) : [],
    enabledSubscriptionGateway(db),
  ])
  const now = Date.now()
  const current = new Map(
    memberships
      .filter(
        (membership) =>
          !membership.closed &&
          (membership.state !== "ended" ||
            (membership.paidUntil?.getTime() ?? 0) > now)
      )
      .map((membership) => [membership.serviceId, membership])
  )
  const services: RequestData["subscription-checkout"]["services"] =
    catalog.flatMap((service) => {
      if (!service.name) return []
      const membership = current.get(service._id)
      const plans = service.plans.flatMap((plan) => {
        if (!plan.name) return []
        const resumable =
          membership?.state === "pending" &&
          !membership.providerReference &&
          membership.planId === plan.id
        const price = resumable ? membership.price : plan.price
        return [
          {
            id: plan.id,
            revision: plan.revision,
            name: resumable ? membership.name : plan.name,
            description: plan.description ?? "",
            monthlyPrice: formatMoney(price, locale),
            availability:
              membership && !resumable
                ? ("subscribed" as const)
                : !stripe?.supports(price.currency)
                  ? ("unavailable" as const)
                  : accountId
                    ? ("available" as const)
                    : ("sign-in" as const),
          },
        ]
      })
      return plans.length
        ? [{ id: service._id, name: service.name, plans }]
        : []
    })
  const firstService = services[0]
  const firstPlan = firstService?.plans[0]
  return {
    data: {
      services,
      plan: firstPlan ?? null,
      availability: firstPlan?.availability ?? "unavailable",
    } satisfies RequestData["subscription-checkout"],
    first:
      firstService && firstPlan
        ? {
            serviceId: firstService.id,
            planId: firstPlan.id,
            revision: firstPlan.revision,
          }
        : null,
  }
}

export async function subscriptionAccountView(
  accountId: string,
  locale: Locale
): Promise<readonly SubscriptionAccountEntry[]> {
  const db = subscriptionDatabase()
  const details = await readCustomerSubscriptionDetails(db, accountId, locale)
  if (!details.length) return []
  const [t, timeZone, stripe] = await Promise.all([
    getTranslations({ locale, namespace: "Subscription" }),
    readStoreTimeZone(db),
    stripeForStore(),
  ])
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  })
  const display = (value: Date | null | undefined) =>
    value ? { iso: value.toISOString(), label: date.format(value) } : undefined

  return details.map(({ membership, serviceName, content }) => {
    const stripeCheckout =
      membership.checkout && membership.gateway === "stripe"
    return {
      id: membership._id,
      serviceName: serviceName ?? null,
      planName: membership.name,
      state: t(subscriptionDisplayState(membership)),
      paidUntil: display(membership.paidUntil),
      nextPaymentAt: display(membership.nextPaymentAt),
      paymentHref:
        stripeCheckout && !membership.paidUntil && !membership.closed
          ? paymentReturnHref(locale, "subscription", membership._id)
          : undefined,
      pendingCheckout:
        membership.state === "pending" && !membership.providerReference
          ? stripeCheckout
            ? "resume"
            : "start"
          : undefined,
      renewal: stripe
        ? subscriptionRenewalChanges(membership).map((id) => ({
            id,
            label: t(`renewal.${id}`),
            description: t(`renewal.${id}Help`),
            destructive: id === "cancel",
          }))
        : [],
      content: content ?? null,
    }
  })
}
