import { headers } from "next/headers"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { NextIntlClientProvider } from "@workspace/i18n"
import { getMessages, getTranslations, getLocale } from "@workspace/i18n/server"
import { storefrontLocales } from "@workspace/themes/site"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { getAdminAuth } from "@/features/auth/server"
import { DetailHeading } from "@/components/icon-action"
import { routes } from "@/config/routes"
import { browseBlueprints } from "../library-actions"
import { getCommerceService } from "../server"
import { BlueprintEditor } from "./blueprint-editor"

export async function VariantWorkspace({
  standalone = false,
  itemId,
}: {
  itemId?: string
  standalone?: boolean
}) {
  const auth = getAdminAuth(),
    h = await headers()
  if ((await auth.getAccess(h, [C.catalogRead])).status !== "authorized")
    return <AccessDenied />
  const [t, locale, messages, initial, write, existing] = await Promise.all([
    getTranslations("Products"),
    getLocale(),
    getMessages(),
    browseBlueprints(null),
    auth.getAccess(h, [C.catalogWrite]),
    itemId ? getCommerceService().options(itemId, null) : null,
  ])
  return (
    <NextIntlClientProvider
      messages={{ VariantLibrary: messages.VariantLibrary }}
    >
      {standalone && (
        <DetailHeading
          title={t("variantLibrary")}
          label={t("back")}
          href={routes.products}
          locale={locale}
        />
      )}
      <BlueprintEditor
        existing={
          existing && {
            labels: existing.items.map((group) => group.labels),
            more: Boolean(existing.next),
          }
        }
        itemId={itemId}
        standalone={standalone}
        initial={initial}
        canWrite={write.status === "authorized"}
        languages={storefrontLocales}
      />
    </NextIntlClientProvider>
  )
}
