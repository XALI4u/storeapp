import { Suspense } from "react"
import { getTranslations } from "@workspace/i18n/server"
import { CommerceScreen } from "@/features/catalog/components/commerce-screen"
import { ItemSkeleton } from "@/features/catalog/components/item-skeleton"

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<{ section?: string | string[] }>
}
export default async function Page(props: Props) {
  const t = await getTranslations("Commerce")
  return (
    <section className="grid gap-6 p-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <Suspense fallback={<ItemSkeleton />}>
        <Screen {...props} />
      </Suspense>
    </section>
  )
}
async function Screen({ params, searchParams }: Props) {
  const { id } = await params
  const { section } = await searchParams
  return <CommerceScreen id={id} section={section} />
}
