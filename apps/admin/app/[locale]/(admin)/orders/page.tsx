import { Suspense } from "react"
import { headers } from "next/headers"
import { notFound } from "next/navigation"
import { getLocale, getTranslations } from "@workspace/i18n/server"
import { CAPABILITIES } from "@workspace/auth/access"
import { connectDatabase } from "@workspace/database/server"
import { formatMoney } from "@workspace/money"
import { listOrdersNeedingSettlement } from "@workspace/orders/server"
import { Badge } from "@workspace/ui/components/badge"
import { buttonVariants } from "@workspace/ui/components/button"
import { Empty, EmptyHeader, EmptyTitle } from "@workspace/ui/components/empty"
import { FeatureSkeleton } from "@/components/feature-skeleton"
import { routes } from "@/config/routes"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { getAdminAuth } from "@/features/auth/server"
import { Link } from "@/i18n/navigation"
import { getAuthConfig } from "@/server/auth-config"

type Query = Promise<{ after?: string }>

async function SettlementQueue({ searchParams }: { searchParams: Query }) {
  const access = await getAdminAuth().getAccess(await headers(), [
    CAPABILITIES.ordersRead,
  ])
  if (access.status !== "authorized") return <AccessDenied />
  const { after } = await searchParams
  if (
    after !== undefined &&
    (typeof after !== "string" || !/^[0-9a-f]{64}$/.test(after))
  )
    notFound()
  const { db } = await connectDatabase(getAuthConfig().database)
  const [page, locale, t] = await Promise.all([
    listOrdersNeedingSettlement(db, after),
    getLocale(),
    getTranslations("Orders"),
  ])
  if (!page.items.length)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t("empty")}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )

  return (
    <>
      <ul className="divide-y rounded-xl border bg-card">
        {page.items.map((order) => (
          <li
            key={order.id}
            className="flex flex-wrap items-center justify-between gap-4 px-4 py-3"
          >
            <div className="grid gap-1">
              <p className="font-medium">{formatMoney(order.total, locale)}</p>
              <p className="text-sm text-muted-foreground">
                {t("reference")}{" "}
                <bdi>
                  {order.provider} / {order.paymentReference}
                </bdi>
              </p>
              {order.capturedAt && (
                <p className="text-sm text-muted-foreground">
                  {t("capturedAt")}{" "}
                  <time dateTime={order.capturedAt.toISOString()}>
                    {new Intl.DateTimeFormat(locale, {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "UTC",
                    }).format(order.capturedAt)}{" "}
                    UTC
                  </time>
                </p>
              )}
            </div>
            <Badge variant="secondary">{t("status")}</Badge>
          </li>
        ))}
      </ul>
      {page.next && (
        <Link
          className={buttonVariants({ variant: "outline" })}
          href={{ pathname: routes.orders, query: { after: page.next } }}
        >
          {t("next")}
        </Link>
      )}
    </>
  )
}

export default async function Page({ searchParams }: { searchParams: Query }) {
  const t = await getTranslations("Orders")
  return (
    <section className="grid gap-6 p-6">
      <header className="grid gap-2">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </header>
      <Suspense fallback={<FeatureSkeleton label={t("loading")} />}>
        <SettlementQueue searchParams={searchParams} />
      </Suspense>
    </section>
  )
}
