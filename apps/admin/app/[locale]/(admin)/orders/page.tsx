import { Suspense } from "react"
import { getTranslations } from "@workspace/i18n/server"
import { AdminTableSkeleton } from "@/components/admin-table"
import { OrdersScreen, type OrdersQuery } from "@/features/orders/screen"

export default async function Page({
  searchParams,
}: {
  searchParams: OrdersQuery
}) {
  const t = await getTranslations("Orders")
  return (
    <section className="grid gap-6 p-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <Suspense fallback={<AdminTableSkeleton label={t("loading")} />}>
        <OrdersScreen searchParams={searchParams} />
      </Suspense>
    </section>
  )
}
