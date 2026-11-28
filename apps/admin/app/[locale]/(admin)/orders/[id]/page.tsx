import { Suspense } from "react"
import { getTranslations } from "@workspace/i18n/server"
import { FeatureSkeleton } from "@/components/feature-skeleton"
import { OrderDetails } from "@/features/orders/details"

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const t = await getTranslations("Orders")
  return (
    <section className="grid gap-6 p-6">
      <Suspense fallback={<FeatureSkeleton label={t("loading")} />}>
        <OrderDetails params={params} />
      </Suspense>
    </section>
  )
}
