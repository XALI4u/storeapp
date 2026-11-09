import { PHYSICAL_MODES, type PhysicalMode } from "@workspace/catalog/variants"
import { Suspense } from "react"
import { getTranslations } from "@workspace/i18n/server"
import { ItemEditor } from "@/features/catalog/components/item-editor"
import { ItemSkeleton } from "@/features/catalog/components/item-skeleton"
type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<{ preparation?: string | string[] }>
}

export default async function Page(props: Props) {
  const t = await getTranslations("Products")
  return (
    <section className="grid gap-6 p-6">
      <h1 className="text-2xl font-semibold">{t("edit")}</h1>
      <Suspense fallback={<ItemSkeleton />}>
        <Editor {...props} />
      </Suspense>
    </section>
  )
}
async function Editor({ params, searchParams }: Props) {
  const { id } = await params
  const { preparation } = await searchParams
  const mode = PHYSICAL_MODES.find(
    (value): value is PhysicalMode => value === preparation
  )
  return <ItemEditor id={id} preparation={mode} />
}
