import { Suspense } from "react"
import { notFound } from "next/navigation"
import { OFFER_MODES } from "@workspace/commerce/catalog/variants"
import { CreateProduct } from "@/features/catalog/components/create-product"
import { ItemSkeleton } from "@/features/catalog/components/item-skeleton"

type Props = { params: Promise<{ mode: string }> }
async function Details({ params }: Props) {
  const { mode } = await params
  const selected = OFFER_MODES.find((value) => value === mode)
  if (!selected) notFound()
  return <CreateProduct mode={selected} />
}
export default function Page(props: Props) {
  return (
    <section className="mx-auto grid w-full max-w-7xl min-w-0 gap-6 p-4 sm:p-6">
      <Suspense fallback={<ItemSkeleton />}>
        <Details {...props} />
      </Suspense>
    </section>
  )
}
