import { Suspense } from "react"
import { CategoryEditor } from "@/features/categories/components/category-editor"
import { CategorySkeleton } from "@/features/categories/components/category-skeleton"
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <section className="grid gap-6 p-6">
      <Suspense fallback={<CategorySkeleton />}>
        <Editor params={params} />
      </Suspense>
    </section>
  )
}
async function Editor({ params }: { params: Promise<{ id: string }> }) {
  return <CategoryEditor id={(await params).id} parentId={null} />
}
