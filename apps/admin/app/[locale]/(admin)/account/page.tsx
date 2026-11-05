import { IdentitySkeleton } from "@/features/identity/components/identity-skeleton"
import { Suspense } from "react"
import { getTranslations } from "@workspace/i18n/server"
import { AccountScreen } from "@/features/identity/components/account-screen"
export default async function Page() {
  const t = await getTranslations("Identity")
  return (
    <section className="grid gap-6 p-6">
      <h1 className="text-2xl font-semibold">{t("account")}</h1>
      <Suspense fallback={<IdentitySkeleton variant="account" />}>
        <AccountScreen />
      </Suspense>
    </section>
  )
}
