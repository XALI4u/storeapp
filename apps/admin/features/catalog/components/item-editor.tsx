import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@workspace/ui/components/card"
import { headers } from "next/headers"
import { notFound } from "next/navigation"
import { NextIntlClientProvider } from "@workspace/i18n"
import { getMessages, getTranslations } from "@workspace/i18n/server"
import { readDigitalFiles } from "@workspace/commerce/catalog/items/digital-file"
import { getDatabase } from "@workspace/database/server"
import { getAuthConfig } from "@/server/auth-config"
import { DigitalFileField } from "./digital-file-field"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { getAdminAuth } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { ProductParcel } from "@/features/shipping/product-parcel"
import { localeInfo } from "@/i18n/config"
import { storefrontLocales } from "@workspace/themes/site"
import { mediaLabels } from "@/features/media/messages"
import { readItemCategories } from "../actions"
import { Link } from "@/i18n/navigation"
import { routes } from "@/config/routes"
import { buttonVariants } from "@workspace/ui/components/button"
import { getCommerceService, getItemService } from "../server"
import { VariantWorkspace } from "./variant-workspace"
import { ItemModeOptions } from "./item-mode-options"
import { ItemForm } from "./item-form"
import { PublicationStatus } from "./publication-status"

export async function ItemEditor({ id }: { id: string }) {
  const requestHeaders = await headers(),
    auth = getAdminAuth()
  if (
    (await auth.getAccess(requestHeaders, [C.catalogRead])).status !==
    "authorized"
  )
    return <AccessDenied />
  const item = await getItemService().get(id)
  if (!item) notFound()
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
  const legacyModes =
    item &&
    !item.editorMode &&
    (await auth.getAccess(requestHeaders, [C.offersRead])).status ===
      "authorized"
      ? (await getCommerceService().offerModesByItem([item.id])).get(item.id)
      : undefined
  const mode =
    item?.editorMode ?? (legacyModes?.length === 1 ? legacyModes[0] : undefined)
  const showDownloads = mode === "digital"
  const digital =
    item && showDownloads
      ? (
          await readDigitalFiles(getDatabase(getAuthConfig().database).db, [
            item.id,
          ])
        ).get(item.id)
      : null
  const canUpload =
    item &&
    showDownloads &&
    canWrite &&
    (await auth.getAccess(requestHeaders, [C.offersWrite, C.offersPublish]))
      .status === "authorized"
  const downloads = await getTranslations("DigitalFile")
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
          variantWorkspace={<VariantWorkspace itemId={item.id} />}
          modeOptions={mode && <ItemModeOptions mode={mode} />}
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
        <section id="product-options" className="grid min-w-0 gap-5">
          {mode && mode !== "digital" && (
            <ProductParcel id={item.id} canWrite={canWrite} />
          )}
          {showDownloads && (
            <Card>
              <CardHeader>
                <CardTitle>{downloads("file")}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                <p className="text-sm text-muted-foreground">
                  {digital?.name ?? downloads("empty")}
                </p>
                {canUpload && (
                  <DigitalFileField
                    id={item.id}
                    labels={{
                      file: downloads("file"),
                      upload: downloads("upload"),
                      pending: downloads("pending"),
                      saved: downloads("saved"),
                      failed: downloads("failed"),
                      storageUnavailable: downloads("storageUnavailable"),
                    }}
                  />
                )}
              </CardContent>
            </Card>
          )}
          <Link
            href={{
              pathname: `${routes.products}/${item.id}/commerce`,
              query: { section: "offers" },
            }}
            className={buttonVariants({
              variant: "outline",
              className: "w-fit",
            })}
          >
            {t("saleSettings")}
          </Link>
        </section>
      )}
    </div>
  )
}
