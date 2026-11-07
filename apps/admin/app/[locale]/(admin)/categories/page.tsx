import { Suspense } from "react"
import { getTranslations } from "@workspace/i18n/server"
import { CategoriesScreen } from "@/features/categories/components/categories-screen"
import { CategorySkeleton } from "@/features/categories/components/category-skeleton"

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ parent?: string; after?: string }>
}) {
  const t = await getTranslations("Categories")
  return (
    <section className="grid gap-6 p-6">
      <div className="grid gap-2">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>
      <Suspense fallback={<CategorySkeleton />}>
        <CategoriesScreen searchParams={searchParams} />
      </Suspense>
    </section>
  )
}
