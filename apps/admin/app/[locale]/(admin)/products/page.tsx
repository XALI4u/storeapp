import { Suspense } from "react"
import { ProductsScreen } from "@/features/catalog/components/products-screen"
import { ItemSkeleton } from "@/features/catalog/components/item-skeleton"

export default function Page({
  searchParams,
}: {
  searchParams: Promise<{ after?: string }>
}) {
  return (
    <section className="grid gap-6 p-6">
      <Suspense fallback={<ItemSkeleton />}>
        <ProductsScreen searchParams={searchParams} />
      </Suspense>
    </section>
  )
}
