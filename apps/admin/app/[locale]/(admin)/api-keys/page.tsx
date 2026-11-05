import { IdentitySkeleton } from "@/features/identity/components/identity-skeleton"
import { Suspense } from "react"
import { getTranslations } from "@workspace/i18n/server"
import { KeysScreen } from "@/features/api-keys/components/keys-screen"
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ offset?: string; search?: string }>
}) {
  const t = await getTranslations("Identity")
  return (
    <section className="grid gap-6 p-6">
      <h1 className="text-2xl font-semibold">{t("keys")}</h1>
      <Suspense fallback={<IdentitySkeleton variant="keys" />}>
        <KeysScreen searchParams={searchParams} />
      </Suspense>
    </section>
  )
}
