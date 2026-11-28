import { Suspense } from "react"
import { ProductTypeSelection } from "@/features/catalog/components/create-product"
import { ItemSkeleton } from "@/features/catalog/components/item-skeleton"

export default function Page() {
  return (
    <section className="mx-auto grid w-full max-w-5xl gap-6 p-4 sm:p-6">
      <Suspense fallback={<ItemSkeleton />}>
        <ProductTypeSelection />
      </Suspense>
    </section>
  )
}
