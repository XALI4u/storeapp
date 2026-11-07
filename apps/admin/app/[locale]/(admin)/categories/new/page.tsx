import { Suspense } from "react"
import { getTranslations } from "@workspace/i18n/server"
import { CategoryEditor } from "@/features/categories/components/category-editor"
import { CategorySkeleton } from "@/features/categories/components/category-skeleton"
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ parent?: string }>
}) {
  const t = await getTranslations("Categories")
  return (
    <section className="grid gap-6 p-6">
      <h1 className="text-2xl font-semibold">{t("create")}</h1>
      <Suspense fallback={<CategorySkeleton />}>
        <Editor searchParams={searchParams} />
      </Suspense>
    </section>
  )
}
async function Editor({
  searchParams,
}: {
  searchParams: Promise<{ parent?: string }>
}) {
  const query = await searchParams
  return (
    <CategoryEditor
      id={null}
      parentId={typeof query.parent === "string" ? query.parent : null}
    />
  )
}
