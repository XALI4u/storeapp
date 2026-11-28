import { Suspense } from "react"
import { getTranslations } from "@workspace/i18n/server"
import { AdminTableSkeleton } from "@/components/admin-table"
import { SubscriptionsScreen } from "@/features/subscriptions/screen"

async function Content({ searchParams }: { searchParams: Promise<{ after?: string }> }) {
  const { after } = await searchParams
  return <SubscriptionsScreen after={after} />
}

export default async function Page({ searchParams }: { searchParams: Promise<{ after?: string }> }) {
  const t = await getTranslations("Subscriptions")
  return (
    <section className="grid gap-6 p-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <Suspense fallback={<AdminTableSkeleton label={t("loading")} />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </section>
  )
}
