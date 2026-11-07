import { Suspense } from "react"
import { getTranslations } from "@workspace/i18n/server"
import { CategoryEditor } from "@/features/categories/components/category-editor"
import { CategorySkeleton } from "@/features/categories/components/category-skeleton"
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const t = await getTranslations("Categories")
  return (
    <section className="grid gap-6 p-6">
      <h1 className="text-2xl font-semibold">{t("edit")}</h1>
      <Suspense fallback={<CategorySkeleton />}>
        <Editor params={params} />
      </Suspense>
    </section>
  )
}
async function Editor({ params }: { params: Promise<{ id: string }> }) {
  return <CategoryEditor id={(await params).id} parentId={null} />
}
