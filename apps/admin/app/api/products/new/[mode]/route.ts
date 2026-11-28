import { applyBlueprint } from "@workspace/commerce/catalog/variants/library"
import { digitalUploadLimit } from "@/server/digital-upload-config"
import { revalidatePath } from "next/cache"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { initializeProductSale } from "@workspace/commerce/catalog/initial-sale"
import { PriceError } from "@workspace/commerce/pricing"
import { InventoryError } from "@workspace/commerce/inventory/server"
import {
  getPricingService,
  publishPriceChanges,
} from "@/features/pricing/server"
import { createProductCapabilities } from "@/features/catalog/create-access"
import { VariantError, OFFER_MODES } from "@workspace/commerce/catalog/variants"
import {
  ItemError,
  ITEM_TRANSLATION_FIELDS,
} from "@workspace/commerce/catalog/items"
import { assignDigitalFile } from "@workspace/commerce/catalog/items/digital-file"
import {
  saveProductParcel,
  ShippingSettingsError,
  PARCEL_FIELDS,
} from "@workspace/shipping/settings"
import { storefrontLocales } from "@workspace/themes/site"
import { getAdminAuth } from "@/features/auth/server"
import { getAuthConfig } from "@/server/auth-config"
import { routes } from "@/config/routes"
import {
  getCommerceService,
  getItemService,
  publishItemChanges,
} from "@/features/catalog/server"
import {
  DigitalUploadError,
  uploadDigitalFile,
} from "@/features/catalog/digital-upload"

const failure = (error: string, status: number) =>
  Response.json({ error }, { status })
// Non-file fields use the same request budget as a default Next Server Action.
const formBudget = 1024 * 1024

export async function POST(
  request: Request,
  { params }: { params: Promise<{ mode: string }> }
) {
  const { mode: value } = await params
  const mode = OFFER_MODES.find((candidate) => candidate === value)
  if (!mode) return failure("invalid", 400)
  if (request.headers.get("origin") !== getAuthConfig().origin)
    return failure("forbidden", 403)
  const auth = getAdminAuth()
  if (
    (await auth.getAccess(request.headers, createProductCapabilities))
      .status !== "authorized"
  )
    return failure("forbidden", 403)
  const maxFile = mode === "digital" ? digitalUploadLimit() : null
  const length = Number(request.headers.get("content-length"))
  if (
    !Number.isSafeInteger(length) ||
    length <= 0 ||
    !request.headers.get("content-type")?.startsWith("multipart/form-data")
  )
    return failure("invalid", 400)
  if (length > formBudget + (maxFile ?? 0)) return failure("tooLarge", 413)
  let data: FormData
  try {
    data = await request.formData()
  } catch {
    return failure("invalid", 400)
  }
  const attachment = data.get("file")
  if (length - (attachment instanceof File ? attachment.size : 0) > formBudget)
    return failure("tooLarge", 413)
  const hasParcel = PARCEL_FIELDS.some((field) => Boolean(data.get(field)))
  if (
    (mode === "digital" && hasParcel) ||
    (attachment !== null &&
      (mode !== "digital" || !(attachment instanceof File)))
  )
    return failure("invalid", 400)
  const status = data.get("status") ?? "draft"
  if (
    status !== "draft" &&
    (await auth.getAccess(request.headers, [C.catalogPublish, C.offersPublish]))
      .status !== "authorized"
  )
    return failure("forbidden", 403)
  const translations: Record<
    string,
    Record<string, FormDataEntryValue | null>
  > = {}
  for (const locale of storefrontLocales) {
    const text = Object.fromEntries(
      ITEM_TRANSLATION_FIELDS.map((key) => [
        key,
        data.get(locale + "." + key) ?? "",
      ])
    )
    if (
      Object.values(text).some(
        (value) => typeof value !== "string" || value.trim()
      )
    )
      translations[locale] = text
  }
  const currency = data.get("currency")
  const decimal = data.get("price")
  const sku = data.get("sku")
  const quantity = data.get("quantity")
  if (typeof currency !== "string" || typeof decimal !== "string" || !decimal)
    return failure("invalidPrice", 422)
  if (sku !== null && typeof sku !== "string") return failure("invalid", 422)
  if (quantity !== null && typeof quantity !== "string")
    return failure("invalidQuantity", 422)
  const categoryId = data.get("categoryId")
  if (categoryId !== null && typeof categoryId !== "string")
    return failure("invalidCategory", 422)
  const encoded = data.get("blueprint")
  let blueprint: unknown
  if (encoded !== null) {
    if (typeof encoded !== "string") return failure("invalidSelection", 422)
    try {
      blueprint = JSON.parse(encoded)
    } catch {
      return failure("invalidSelection", 422)
    }
  }
  let upload: Awaited<ReturnType<typeof uploadDigitalFile>> | undefined
  try {
    if (attachment instanceof File) {
      if (
        (
          await auth.getAccess(request.headers, [
            C.catalogWrite,
            C.offersWrite,
            C.offersPublish,
          ])
        ).status !== "authorized"
      )
        return failure("forbidden", 403)
      upload = await uploadDigitalFile(
        attachment.name,
        attachment.size,
        attachment.stream(),
        request.signal
      )
    }
    const product = await getItemService().save(
      null,
      null,
      {
        editorMode: mode,
        status,
        imageId: data.get("imageId") || null,
        translations,
      },
      async (db, id, session, item) => {
        if (upload) await assignDigitalFile(db, id, upload.file, session)
        if (hasParcel) await saveProductParcel(db, id, data, session)
        const variantId =
          encoded !== null
            ? await applyBlueprint(
                db,
                session,
                getCommerceService(),
                storefrontLocales,
                blueprint,
                id,
                item.status,
                sku?.trim() || null
              )
            : null
        await initializeProductSale(
          db,
          session,
          item,
          { currency, decimal, sku: sku?.trim() || null, quantity, variantId },
          getCommerceService(),
          getPricingService()
        )
      },
      categoryId || undefined
    )
    // The file is now owned by the committed product, even if cache invalidation fails.
    upload = undefined
    revalidatePath(routes.products, "layout")
    await Promise.all([publishItemChanges(), publishPriceChanges()])
    return Response.json({ id: product.id }, { status: 201 })
  } catch (error) {
    // An uncertain commit may already reference this object. Keep it in that case.
    const uncertain =
      error &&
      typeof error === "object" &&
      "hasErrorLabel" in error &&
      typeof error.hasErrorLabel === "function" &&
      error.hasErrorLabel("UnknownTransactionCommitResult")
    if (upload && !uncertain) await upload.discard()
    if (error instanceof PriceError)
      return failure(
        error.code === "invalid" ? "invalidPrice" : error.code,
        error.code === "forbidden" ? 403 : 422
      )
    if (error instanceof VariantError)
      return failure(error.code, error.code === "forbidden" ? 403 : 422)
    if (error instanceof InventoryError) return failure("invalidQuantity", 422)
    if (error instanceof DigitalUploadError)
      return failure(error.code, error.status)
    if (error instanceof ItemError)
      return failure(error.code, error.code === "forbidden" ? 403 : 422)
    if (error instanceof ShippingSettingsError)
      return failure("invalidParcel", 422)
    return failure("failed", 503)
  }
}
