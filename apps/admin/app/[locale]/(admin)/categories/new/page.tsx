import { Suspense } from "react"
import { CategoryEditor } from "@/features/categories/components/category-editor"
import { CategorySkeleton } from "@/features/categories/components/category-skeleton"
export default function Page({
  searchParams,
}: {
  searchParams: Promise<{ parent?: string }>
}) {
  return (
    <section className="grid gap-6 p-6">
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
