import { IdentitySkeleton } from "@/features/identity/components/identity-skeleton"
import { Suspense } from "react"
import { getTranslations } from "@workspace/i18n/server"
import { UserScreen } from "@/features/identity/components/user-screen"
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const t = await getTranslations("Identity")
  return (
    <section className="grid gap-6 p-6">
      <h1 className="text-2xl font-semibold">{t("user")}</h1>
      <Suspense fallback={<IdentitySkeleton variant="user" />}>
        <UserScreen params={params} />
      </Suspense>
    </section>
  )
}
