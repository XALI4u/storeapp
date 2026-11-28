import { headers } from "next/headers"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { connectDatabase } from "@workspace/database/server"
import { readStoreTimeZone } from "@workspace/database/store"
import { getLocale, getTranslations } from "@workspace/i18n/server"
import { formatMoney } from "@workspace/commerce/money"
import {
  listSubscriptions,
  listSubscriptionServices,
  subscriptionDisplayState,
  subscriptionRenewalChanges,
} from "@workspace/commerce/orders/subscriptions"
import { readStripeConnection } from "@workspace/payments/stripe-connection"
import { readPricingSettings } from "@workspace/commerce/pricing/settings"
import { RenewalActions } from "./renewal-actions"
import { AdminTable } from "@/components/admin-table"
import { AdminListPagination } from "@/components/admin-list-pagination"
import { routes } from "@/config/routes"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { getAdminAuth } from "@/features/auth/server"
import { getAuthConfig } from "@/server/auth-config"
import { manageSubscription } from "./actions"
import { SubscriptionCatalog } from "./catalog"

export async function SubscriptionsScreen({ after }: { after?: string }) {
  const auth = getAdminAuth()
  const request = await headers()
  if ((await auth.getAccess(request, [C.ordersRead])).status !== "authorized")
    return <AccessDenied />
  const { db } = await connectDatabase(getAuthConfig().database)
  const [
    page,
    services,
    pricing,
    access,
    paymentAccess,
    locale,
    t,
    timeZone,
    stripeConnection,
  ] = await Promise.all([
    listSubscriptions(db, after),
    listSubscriptionServices(db),
    readPricingSettings(db),
    auth.getAccess(request, [C.catalogWrite, C.catalogPublish, C.pricingWrite]),
    auth.getAccess(request, [C.paymentsWrite]),
    getLocale(),
    getTranslations("Subscriptions"),
    readStoreTimeZone(db),
    readStripeConnection(db),
  ])
  const serviceNames = new Map(
    services.map((service) => [service._id, service.names[locale]])
  )
  const canManage = paymentAccess.status === "authorized"
  const stripeReady = Boolean(
    stripeConnection && process.env.PAYMENT_ADMIN_PRIVATE_KEY
  )
  const currency = pricing?.settings?.currency
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  })
  const display = (value?: Date) =>
    value ? (
      <time dateTime={value.toISOString()}>{date.format(value)}</time>
    ) : (
      t("none")
    )
  return (
    <>
      <SubscriptionCatalog
        services={services}
        currency={currency}
        canEdit={access.status === "authorized"}
      />
      <AdminTable
        caption={t("title")}
        empty={t("empty")}
        rows={page.rows}
        getKey={(row) => row._id}
        columns={[
          {
            key: "service",
            heading: t("service"),
            cell: (row) => serviceNames.get(row.serviceId) ?? t("none"),
          },
          { key: "plan", heading: t("plan"), cell: (row) => row.name },
          {
            key: "customer",
            heading: t("customer"),
            cell: (row) => <bdi>{row.email}</bdi>,
          },
          {
            key: "state",
            heading: t("state"),
            cell: (row) => t(`states.${subscriptionDisplayState(row)}`),
          },
          {
            key: "price",
            heading: t("price"),
            cell: (row) => formatMoney(row.price, locale),
          },
          {
            key: "paidUntil",
            heading: t("paidUntil"),
            cell: (row) => display(row.paidUntil),
          },
          {
            key: "nextPayment",
            heading: t("nextPayment"),
            cell: (row) => display(row.nextPaymentAt),
          },
          ...(canManage
            ? [
                {
                  key: "renewal",
                  heading: t("renewal.title"),
                  cell: (row: (typeof page.rows)[number]) =>
                    stripeReady ? (
                      <RenewalActions
                        options={subscriptionRenewalChanges(row).map((id) => ({
                          id,
                          label: t(`renewal.${id}`),
                          description: t(`renewal.${id}Help`),
                          destructive: id === "cancel",
                        }))}
                        act={manageSubscription.bind(null, row._id)}
                        labels={{
                          back: t("renewal.back"),
                          pending: t("renewal.pending"),
                          saved: t("renewal.saved"),
                          failed: t("renewal.failed"),
                        }}
                      />
                    ) : subscriptionRenewalChanges(row).length ? (
                      t("renewal.notConfigured")
                    ) : null,
                },
              ]
            : []),
        ]}
      />
      <AdminListPagination
        label={t("title")}
        previous={
          after ? { href: routes.subscriptions, label: t("first") } : undefined
        }
        next={
          page.next
            ? {
                href: {
                  pathname: routes.subscriptions,
                  query: { after: page.next },
                },
                label: t("next"),
              }
            : undefined
        }
      />
    </>
  )
}
