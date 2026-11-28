import { Suspense } from "react"
import { ItemEditor } from "@/features/catalog/components/item-editor"
import { ItemSkeleton } from "@/features/catalog/components/item-skeleton"
type Props = {
  params: Promise<{ id: string }>
}

export default function Page(props: Props) {
  return (
    <section className="mx-auto grid w-full min-w-0 max-w-7xl gap-6 p-4 sm:p-6">
      <Suspense fallback={<ItemSkeleton />}>
        <Editor {...props} />
      </Suspense>
    </section>
  )
}
async function Editor({ params }: Props) {
  const { id } = await params
  return <ItemEditor id={id} />
}
