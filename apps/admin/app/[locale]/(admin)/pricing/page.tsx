import { Suspense } from "react"
import { getTranslations } from "@workspace/i18n/server"
import { FeatureSkeleton } from "@/components/feature-skeleton"
import { PricingScreen } from "@/features/pricing/screen"
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ offer?: string; after?: string }>
}) {
  const t = await getTranslations("Pricing")
  return (
    <section className="grid gap-6 p-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <Suspense fallback={<FeatureSkeleton label={t("loading")} />}>
        <PricingScreen searchParams={searchParams} />
      </Suspense>
    </section>
  )
}
