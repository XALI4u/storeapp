import { VariantWorkspace } from "./variant-workspace"
import { CreateCategoryField } from "./create-category-field"
import { NextIntlClientProvider } from "@workspace/i18n"
import { headers } from "next/headers"
import { HugeiconsIcon } from "@hugeicons/react"
import { Download01Icon, PackageIcon } from "@hugeicons/core-free-icons"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { ITEM_LIMITS, ITEM_STATUSES } from "@workspace/commerce/catalog/items"
import {
  PHYSICAL_MODES,
  VARIANT_LIMITS,
  type OfferMode,
} from "@workspace/commerce/catalog/variants"
import { getMessages, getLocale, getTranslations } from "@workspace/i18n/server"
import { storefrontLocales } from "@workspace/themes/site"
import { buttonVariants } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@workspace/ui/components/card"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { Textarea } from "@workspace/ui/components/textarea"
import { TextField } from "@/components/forms/text-field"
import { DetailHeading } from "@/components/icon-action"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { getAdminAuth } from "@/features/auth/server"
import { getStorePricingSettings } from "@/features/pricing/server"
import { createProductCapabilities } from "../create-access"
import { MONEY_INPUT_DIGITS } from "@workspace/commerce/money"
import { mediaLabels } from "@/features/media/messages"
import { localeInfo } from "@/i18n/config"
import { routes } from "@/config/routes"
import { Link } from "@/i18n/navigation"
import { ProductSubmission, CreateCover } from "./product-submission"
import { ItemModeOptions } from "./item-mode-options"
import { ParcelFields } from "@/features/shipping/parcel-fields"
import { digitalUploadLimit } from "@/server/digital-upload-config"

const typePage = `${routes.products}/new`

export async function ProductTypeSelection() {
  const auth = await getAdminAuth().getAccess(
    await headers(),
    createProductCapabilities
  )
  if (auth.status !== "authorized") return <AccessDenied />
  const t = await getTranslations("Products")
  return (
    <>
      <DetailHeading
        href={routes.products}
        locale={await getLocale()}
        label={t("back")}
        title={t("productType")}
      />
      <div className="grid items-stretch gap-4 sm:grid-cols-2">
        {(["physical", "digital"] as const).map((kind) => (
          <Card key={kind}>
            <CardHeader>
              <HugeiconsIcon
                icon={kind === "physical" ? PackageIcon : Download01Icon}
                aria-hidden="true"
                className="mb-2 size-6 text-muted-foreground"
              />
              <CardTitle>
                {t(kind === "physical" ? "physicalProduct" : "digitalProduct")}
              </CardTitle>
              <CardDescription>
                {t(kind === "physical" ? "physicalHint" : "digitalHint")}
              </CardDescription>
            </CardHeader>
            <CardContent className="mt-auto flex flex-wrap gap-2">
              {(kind === "physical"
                ? PHYSICAL_MODES
                : (["digital"] as const)
              ).map((mode) => (
                <Link
                  key={mode}
                  href={`${typePage}/${mode}`}
                  className={buttonVariants({ variant: "outline", size: "lg" })}
                >
                  {t(mode)}
                </Link>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  )
}

export async function CreateProduct({ mode }: { mode: OfferMode }) {
  const h = await headers(),
    auth = getAdminAuth()
  if (
    (await auth.getAccess(h, createProductCapabilities)).status !== "authorized"
  )
    return <AccessDenied />
  const [
    t,
    downloads,
    shipping,
    locale,
    media,
    publish,
    upload,
    pricing,
    prices,
    commerce,
    categories,
    messages,
  ] = await Promise.all([
    getTranslations("Products"),
    getTranslations("DigitalFile"),
    getTranslations("ShippingSettings"),
    getLocale(),
    mediaLabels(),
    auth.getAccess(h, [C.catalogPublish, C.offersPublish]),
    mode === "digital"
      ? auth.getAccess(h, [C.offersWrite, C.offersPublish])
      : null,
    getStorePricingSettings(),
    getTranslations("Pricing"),
    getTranslations("Commerce"),
    auth.getAccess(h, [C.categoriesRead]),
    getMessages(),
  ])
  const currency = pricing?.settings?.currency
  if (!currency)
    return (
      <>
        <DetailHeading
          href={typePage}
          locale={locale}
          label={t("productType")}
          title={t("saleSettings")}
        />
        <p>{t("configurePricing")}</p>
        <Link
          className={buttonVariants({ variant: "outline", className: "w-fit" })}
          href={routes.settings}
        >
          {t("pricingSettingsLink")}
        </Link>
      </>
    )
  const limit = mode === "digital" ? digitalUploadLimit() : null
  return (
    <>
      <DetailHeading
        href={typePage}
        locale={locale}
        label={t("productType")}
        title={t("createTyped", {
          type:
            mode === "digital"
              ? t("digitalProduct")
              : t("physicalMode", { mode: t(mode) }),
        })}
      />
      <ProductSubmission
        mode={mode}
        save={t("save")}
        saving={t("saving")}
        errors={{
          invalidSelection: t("invalidSelection"),
          invalidCategory: t("invalidCategory"),
          duplicateCombination: t("duplicateCombination"),
          compositionLocked: t("compositionLocked"),
          duplicateSku: commerce("duplicateSku"),
          missingDigitalFile: t("fileRequiredToPublish"),
          ...Object.fromEntries(
            (
              [
                "failed",
                "invalid",
                "forbidden",
                "notInitialized",
                "duplicateSlug",
                "invalidImage",
                "tooLarge",
                "storageUnavailable",
                "invalidParcel",
                "invalidFile",
                "invalidPrice",
                "invalidQuantity",
              ] as const
            ).map((key) => [key, t(key)])
          ),
        }}
      >
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)]">
          <div className="grid min-w-0 gap-5">
            <Card>
              <CardHeader>
                <CardTitle>{t("saleSettings")}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <input type="hidden" name="currency" value={currency} />
                <TextField
                  id="product-price"
                  name="price"
                  label={t("priceInCurrency", { currency })}
                  description={prices("amountHelp")}
                  inputMode="decimal"
                  dir="ltr"
                  maxLength={MONEY_INPUT_DIGITS}
                  required
                />
                <TextField
                  id="product-sku"
                  name="sku"
                  label={commerce("sku")}
                  dir="ltr"
                  maxLength={VARIANT_LIMITS.sku}
                />
                {mode === "ready" && (
                  <TextField
                    id="product-quantity"
                    name="quantity"
                    label={t("startingQuantity")}
                    type="number"
                    min={0}
                    step={1}
                    required
                  />
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>
                  {mode === "digital" ? downloads("file") : shipping("parcel")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {mode === "digital" ? (
                  <>
                    <Input
                      type="file"
                      name="file"
                      aria-label={downloads("file")}
                      disabled={upload?.status !== "authorized" || !limit}
                    />
                    {upload?.status !== "authorized" ? (
                      <p>{t("forbidden")}</p>
                    ) : (
                      !limit && (
                        <p role="status">{downloads("storageUnavailable")}</p>
                      )
                    )}
                  </>
                ) : (
                  <ParcelFields />
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>{t("content")}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                {storefrontLocales.map((language, index) => (
                  <details
                    key={language}
                    open={index === 0}
                    className="rounded-lg border p-3"
                  >
                    <summary className="cursor-pointer font-medium">
                      {localeInfo[language].label}
                    </summary>
                    <div
                      dir={localeInfo[language].direction}
                      className="mt-4 grid gap-4"
                    >
                      {(["name", "slug"] as const).map((field) => (
                        <TextField
                          key={field}
                          id={language + "-" + field}
                          name={language + "." + field}
                          label={t(field)}
                          maxLength={ITEM_LIMITS[field]}
                        />
                      ))}
                      <div className="grid gap-2">
                        <Label htmlFor={language + "-description"}>
                          {t("contentDescription")}
                        </Label>
                        <Textarea
                          id={language + "-description"}
                          name={language + ".description"}
                          maxLength={ITEM_LIMITS.description}
                        />
                      </div>
                      <TextField
                        id={language + "-alt"}
                        name={language + ".imageAlt"}
                        label={t("imageAlt")}
                        maxLength={ITEM_LIMITS.imageAlt}
                      />
                      <details>
                        <summary className="cursor-pointer font-medium">
                          {t("searchAppearance")}
                        </summary>
                        <div className="mt-3 grid gap-3">
                          {(["seoTitle", "seoDescription"] as const).map(
                            (field) => (
                              <TextField
                                key={field}
                                id={language + "-" + field}
                                name={language + "." + field}
                                label={t(field)}
                                maxLength={ITEM_LIMITS[field]}
                              />
                            )
                          )}
                        </div>
                      </details>
                    </div>
                  </details>
                ))}
              </CardContent>
            </Card>
          </div>
          <div className="grid min-w-0 gap-5">
            <ItemModeOptions mode={mode} />
            {categories.status === "authorized" && (
              <NextIntlClientProvider
                messages={{
                  Products: messages.Products,
                  Categories: messages.Categories,
                }}
              >
                <CreateCategoryField />
              </NextIntlClientProvider>
            )}
            <VariantWorkspace />
            <Card>
              <CardHeader>
                <CardTitle>{t("status")}</CardTitle>
              </CardHeader>
              <CardContent>
                {publish.status === "authorized" ? (
                  <fieldset
                    className="flex flex-wrap gap-3"
                    aria-label={t("status")}
                  >
                    {ITEM_STATUSES.map((status) => (
                      <Label key={status}>
                        <input
                          type="radio"
                          className="accent-primary"
                          name="status"
                          value={status}
                          defaultChecked={status === "draft"}
                        />
                        {t(status)}
                      </Label>
                    ))}
                  </fieldset>
                ) : (
                  t("draft")
                )}
              </CardContent>
            </Card>
            <CreateCover
              labels={media}
              title={t("image")}
              clear={t("clearImage")}
            />
          </div>
        </div>
      </ProductSubmission>
    </>
  )
}
