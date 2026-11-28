import { headers } from "next/headers"
import { notFound } from "next/navigation"
import { NextIntlClientProvider } from "@workspace/i18n"
import { getMessages, getTranslations } from "@workspace/i18n/server"
import { CAPABILITIES as C, type Capability } from "@workspace/auth/access"
import { getAdminAuth } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { localeInfo } from "@/i18n/config"
import { storefrontLocales } from "@workspace/themes/site"
import { getCommerceService, getItemService } from "../server"
import { CommerceEditor } from "./commerce-editor"
export async function CommerceScreen({
  id,
  section,
}: {
  id: string
  section?: string | string[]
}) {
  const auth = getAdminAuth(),
    requestHeaders = await headers()
  const can = async (cap: Capability) =>
    (await auth.getAccess(requestHeaders, [cap])).status === "authorized"
  if (!(await can(C.catalogRead))) return <AccessDenied />
  const item = await getItemService().get(id)
  if (!item) notFound()
  const permissions = {
    pricingRead: await can(C.pricingRead),
    write: await can(C.catalogWrite),
    publish: await can(C.catalogPublish),
    remove: await can(C.catalogDelete),
    offersRead: await can(C.offersRead),
    offersWrite: await can(C.offersWrite),
    offersPublish: await can(C.offersPublish),
    offersDelete: await can(C.offersDelete),
  }
  if (!(await getCommerceService().initialized())) {
    const t = await getTranslations("Commerce")
    return <p role="status">{t("notInitialized")}</p>
  }
  const service = getCommerceService(),
    groups = await service.options(id, null),
    variants = await service.variants(id),
    offers = permissions.offersRead ? await service.offers(id) : null,
    messages = await getMessages()
  const modes =
    !item.editorMode && permissions.offersRead
      ? (await service.offerModesByItem([id])).get(id)
      : undefined
  const fixedMode =
    item.editorMode ?? (modes?.length === 1 ? modes[0] : undefined)
  return (
    <NextIntlClientProvider
      messages={{ Commerce: messages.Commerce, Pricing: messages.Pricing }}
    >
      <CommerceEditor
        itemId={id}
        preparation={fixedMode}
        fixedMode={fixedMode}
        productLabels={Object.fromEntries(
          Object.entries(item.translations).map(([locale, translation]) => [
            locale,
            translation.name,
          ])
        )}
        initialStep={
          section === "variants" ||
          (section === "offers" && permissions.offersRead)
            ? section
            : "groups"
        }
        permissions={permissions}
        simpleSku={await service.simpleSku(id)}
        groups={groups}
        variants={variants}
        offers={offers}
        contentLocales={storefrontLocales.map((value) => ({
          value,
          label: localeInfo[value].label,
        }))}
      />
    </NextIntlClientProvider>
  )
}
