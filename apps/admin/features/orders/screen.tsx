import { headers } from "next/headers"
import Form from "next/form"
import { notFound } from "next/navigation"
import { getLocale, getTranslations } from "@workspace/i18n/server"
import { CAPABILITIES } from "@workspace/auth/access"
import { connectDatabase } from "@workspace/database/server"
import { formatMoney } from "@workspace/commerce/money"
import { ORDER_STATUSES, listOrders } from "@workspace/commerce/orders/server"
import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import { Label } from "@workspace/ui/components/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { AdminTable } from "@/components/admin-table"
import { AdminListPagination } from "@/components/admin-list-pagination"
import { routes } from "@/config/routes"
import { Link } from "@/i18n/navigation"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { getAdminAuth } from "@/features/auth/server"
import { getAuthConfig } from "@/server/auth-config"

export type OrdersQuery = Promise<{
  after?: string
  status?: string
}>

export async function OrdersScreen({
  searchParams,
}: {
  searchParams: OrdersQuery
}) {
  const access = await getAdminAuth().getAccess(await headers(), [
    CAPABILITIES.ordersRead,
  ])
  if (access.status !== "authorized") return <AccessDenied />

  const { after, status: requestedStatus } = await searchParams
  if (
    after !== undefined &&
    (typeof after !== "string" || !/^[0-9a-f]{64}$/.test(after))
  )
    notFound()

  const status = ORDER_STATUSES.find((state) => state === requestedStatus)
  const { db } = await connectDatabase(getAuthConfig().database)
  const [page, locale, t] = await Promise.all([
    listOrders(db, after, status),
    getLocale(),
    getTranslations("Orders"),
  ])
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  })
  const renderDate = (value: Date) => (
    <time dateTime={value.toISOString()}>{date.format(value)}</time>
  )
  const href = (after?: string) => ({
    pathname: routes.orders,
    query: { after, status },
  })
  const statusItems = {
    all: t("allStatuses"),
    ...Object.fromEntries(
      ORDER_STATUSES.map((state) => [state, t(`states.${state}`)])
    ),
  }

  return (
    <div className="grid min-w-0 gap-3">
      <Form
        action=""
        key={status ?? "all"}
        prefetch={false}
        className="flex flex-wrap items-end gap-3"
      >
        <div className="grid gap-2">
          <Label htmlFor="orders-status">{t("statusColumn")}</Label>
          <Select
            name="status"
            defaultValue={status ?? "all"}
            items={statusItems}
          >
            <SelectTrigger id="orders-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(statusItems).map(([id, label]) => (
                <SelectItem key={id} value={id}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button type="submit" variant="outline">
          {t("applyFilter")}
        </Button>
      </Form>
      <AdminTable
        rows={page.items}
        getKey={(order) => order.id}
        caption={t("title")}
        empty={status ? t("filteredEmpty") : t("checkoutEmpty")}
        columns={[
          {
            key: "reference",
            heading: t("reference"),
            cell: (order) => (
              <div className="max-w-[24rem] font-medium [overflow-wrap:anywhere] whitespace-normal">
                <Link
                  href={routes.orders + "/" + order.id}
                  className="underline-offset-4 hover:underline"
                >
                  <bdi>{order.reference}</bdi>
                </Link>
              </div>
            ),
          },
          {
            key: "status",
            heading: t("statusColumn"),
            cell: (order) => (
              <div className="flex flex-wrap gap-2">
                <Badge
                  variant={order.status === "paid" ? "default" : "secondary"}
                >
                  {t(`states.${order.status}`)}
                </Badge>
                {order.sandbox && (
                  <Badge variant="outline">{t("sandbox")}</Badge>
                )}
              </div>
            ),
          },
          {
            key: "total",
            heading: t("totalColumn"),
            cell: (order) => <bdi>{formatMoney(order.total, locale)}</bdi>,
          },
          {
            key: "provider",
            heading: t("providerColumn"),
            cell: (order) => <bdi>{order.provider}</bdi>,
          },
          {
            key: "created",
            heading: t("createdColumn"),
            cell: (order) => renderDate(order.createdAt),
          },
        ]}
      />
      <AdminListPagination
        label={t("checkoutPages")}
        previous={after ? { href: href(), label: t("first") } : undefined}
        next={
          page.next
            ? {
                href: href(page.next),
                label: t("next"),
              }
            : undefined
        }
      />
    </div>
  )
}
