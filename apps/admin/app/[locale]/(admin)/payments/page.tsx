import { Suspense } from "react"
import { getTranslations } from "@workspace/i18n/server"
import { FeatureSkeleton } from "@/components/feature-skeleton"
import { PaymentSettingsScreen } from "@/features/payments/screen"

export default async function Page() {
  const t = await getTranslations("PaymentSettings")
  return (
    <section className="grid gap-6 p-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <Suspense fallback={<FeatureSkeleton label={t("loading")} />}>
        <PaymentSettingsScreen />
      </Suspense>
    </section>
  )
}
