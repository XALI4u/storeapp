import { headers } from "next/headers"
import { notFound } from "next/navigation"
import { NextIntlClientProvider } from "@workspace/i18n"
import { getLocale, getMessages, getTranslations } from "@workspace/i18n/server"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { getAdminAuth } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { localeInfo } from "@/i18n/config"
import { storefrontLocales } from "@workspace/themes/site"
import { mediaLabels } from "@/features/media/messages"
import { DetailHeading } from "@/components/icon-action"
import { routes } from "@/config/routes"
import { getCategoryService } from "../server"
import { CategoryForm } from "./category-form"
import { PublicationStatus } from "./publication-status"

export async function CategoryEditor({
  id,
  parentId,
}: {
  id: string | null
  parentId: string | null
}) {
  const requestHeaders = await headers(),
    auth = getAdminAuth()
  if (
    (await auth.getAccess(requestHeaders, [C.categoriesRead])).status !==
    "authorized"
  )
    return <AccessDenied />
  const category = id ? await getCategoryService().get(id) : null
  if (id && !category) notFound()
  const can = async (
    capability:
      | typeof C.categoriesWrite
      | typeof C.categoriesPublish
      | typeof C.categoriesDelete
  ) =>
    (await auth.getAccess(requestHeaders, [capability])).status === "authorized"
  const [canWrite, canPublish, canDelete] = await Promise.all([
    can(C.categoriesWrite),
    can(C.categoriesPublish),
    can(C.categoriesDelete),
  ])
  const t = await getTranslations("Categories"),
    locale = await getLocale(),
    messages = await getMessages()
  const publication = await getCategoryService().publication()
  return (
    <div className="grid gap-6">
      <DetailHeading
        href={{
          pathname: routes.categories,
          query: { parent: category?.parentId ?? parentId ?? undefined },
        }}
        label={t("back")}
        locale={locale}
        title={
          category
            ? (category.translations[locale]?.name ?? t("edit"))
            : t("create")
        }
      />
      <NextIntlClientProvider messages={{ Categories: messages.Categories }}>
        {publication?.revalidationPending && (
          <PublicationStatus canRetry={canPublish} />
        )}
        <CategoryForm
          category={category}
          parentId={parentId}
          contentLocales={storefrontLocales.map((value) => ({
            value,
            label: localeInfo[value].label,
          }))}
          mediaLabels={await mediaLabels()}
          canWrite={canWrite}
          canPublish={canPublish}
          canDelete={canDelete}
        />
      </NextIntlClientProvider>
    </div>
  )
}
