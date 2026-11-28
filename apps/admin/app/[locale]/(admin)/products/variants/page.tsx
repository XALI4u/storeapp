import { Suspense } from "react"
import { ItemSkeleton } from "@/features/catalog/components/item-skeleton"
import { VariantWorkspace } from "@/features/catalog/components/variant-workspace"
export default function Page() {
  return (
    <section className="mx-auto grid w-full max-w-5xl gap-6 p-4 sm:p-6">
      <Suspense fallback={<ItemSkeleton />}>
        <VariantWorkspace standalone />
      </Suspense>
    </section>
  )
}
