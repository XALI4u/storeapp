import { Suspense } from "react"
import { ItemEditor } from "@/features/catalog/components/item-editor"
import { ItemSkeleton } from "@/features/catalog/components/item-skeleton"
export default function Page() {
  return (
    <section className="grid gap-6 p-6">
      <Suspense fallback={<ItemSkeleton />}>
        <ItemEditor id={null} />
      </Suspense>
    </section>
  )
}
