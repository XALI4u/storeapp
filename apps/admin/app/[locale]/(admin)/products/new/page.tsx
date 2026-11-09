import { Suspense } from "react"
import { getTranslations } from "@workspace/i18n/server"
import { ItemEditor } from "@/features/catalog/components/item-editor"
import { ItemSkeleton } from "@/features/catalog/components/item-skeleton"
export default async function Page() {
  const t = await getTranslations("Products")
  return (
    <section className="grid gap-6 p-6">
      <h1 className="text-2xl font-semibold">{t("create")}</h1>
      <Suspense fallback={<ItemSkeleton />}>
        <ItemEditor id={null} />
      </Suspense>
    </section>
  )
}
