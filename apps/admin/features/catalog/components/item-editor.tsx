import { Suspense } from "react"
import { CommerceScreen } from "./commerce-screen"
import { ItemSkeleton } from "./item-skeleton"
import { headers } from "next/headers"
import { notFound } from "next/navigation"
import { NextIntlClientProvider } from "@workspace/i18n"
import { getMessages, getTranslations } from "@workspace/i18n/server"
import type { PhysicalMode } from "@workspace/catalog/variants"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { getAdminAuth } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { localeInfo } from "@/i18n/config"
import { storefrontLocales } from "@workspace/themes/site"
import { mediaLabels } from "@/features/media/messages"
import { readItemCategories } from "../actions"
import { getItemService } from "../server"
import { ItemForm } from "./item-form"
import { PublicationStatus } from "./publication-status"

export async function ItemEditor({
  id,
  preparation,
}: {
  id: string | null
  preparation?: PhysicalMode
}) {
  const requestHeaders = await headers(),
    auth = getAdminAuth()
  if (
    (await auth.getAccess(requestHeaders, [C.catalogRead])).status !==
    "authorized"
  )
    return <AccessDenied />
  const item = id ? await getItemService().get(id) : null
  if (id && !item) notFound()
  const can = async (
    capability:
      | typeof C.catalogWrite
      | typeof C.catalogPublish
      | typeof C.catalogDelete
      | typeof C.categoriesRead
  ) =>
    (await auth.getAccess(requestHeaders, [capability])).status === "authorized"
  const [canWrite, canPublish, canDelete, canReadCategories] =
    await Promise.all([
      can(C.catalogWrite),
      can(C.catalogPublish),
      can(C.catalogDelete),
      can(C.categoriesRead),
    ])
  const t = await getTranslations("Products"),
    messages = await getMessages()
  const publication = await getItemService().publication()
  return (
    <div className="grid gap-6">
      <NextIntlClientProvider
        messages={{
          Products: messages.Products,
          Categories: messages.Categories,
        }}
      >
        {publication?.revalidationPending && (
          <PublicationStatus canRetry={canPublish} />
        )}
        <ItemForm
          item={item}
          contentLocales={storefrontLocales.map((value) => ({
            value,
            label: localeInfo[value].label,
          }))}
          mediaLabels={await mediaLabels()}
          canWrite={canWrite}
          canPublish={canPublish}
          canDelete={canDelete}
          categories={
            item && canReadCategories
              ? await readItemCategories(item.id, null)
              : null
          }
        />
      </NextIntlClientProvider>
      {item && (
        <details
          id="product-sale"
          open={preparation !== undefined ? true : undefined}
          className="rounded-xl border p-4"
        >
          <summary className="cursor-pointer font-semibold">
            {t("saleSettings")}
          </summary>
          <div className="mt-4">
            <Suspense fallback={<ItemSkeleton />}>
              <CommerceScreen
                id={item.id}
                section="offers"
                preparation={preparation}
              />
            </Suspense>
          </div>
        </details>
      )}
    </div>
  )
}
