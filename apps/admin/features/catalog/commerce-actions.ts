"use server"
import { headers } from "next/headers"
import { hasLocale } from "@workspace/i18n"
import { CAPABILITIES as C } from "@workspace/auth/access"
import {
  VariantError,
  type VariantInput,
  type OfferInput,
  type OfferView,
  type Labels,
} from "@workspace/commerce/catalog/variants"
import { getAdminAuth } from "@/features/auth/server"
import { locales } from "@/i18n/config"
import { getCommerceService, publishItemChanges } from "./server"
export async function readCommerce(
  itemId: string,
  kind: "groups" | "values" | "variants" | "offers",
  groupId: string | null = null,
  after: string | null = null
) {
  try {
    const service = getCommerceService()
    if (kind === "groups" || kind === "values")
      return {
        ok: true as const,
        kind,
        data: await service.options(
          itemId,
          kind === "groups" ? null : groupId,
          after
        ),
      }
    if (kind === "variants")
      return {
        ok: true as const,
        kind,
        data: await service.variants(itemId, after),
      }
    if (kind === "offers")
      return {
        ok: true as const,
        kind,
        data: await service.offers(itemId, after),
      }
    return { ok: false as const }
  } catch {
    return { ok: false as const }
  }
}
export type CommerceResult = {
  status:
    | "saved"
    | "deleted"
    | "failed"
    | import("@workspace/commerce/catalog/variants").VariantErrorCode
  revalidationPending?: boolean
  offer?: OfferView
}
export async function saveCommerce(
  locale: string,
  itemId: string,
  command:
    | {
        kind: "option"
        groupId: string | null
        id: string | null
        revision: number | null
        labels: Labels
      }
    | {
        kind: "variant"
        id: string | null
        revision: number | null
        input: VariantInput
      }
    | {
        kind: "offer"
        id: string | null
        revision: number | null
        input: OfferInput
      }
): Promise<CommerceResult> {
  if (!hasLocale(locales, locale)) return { status: "invalid" }
  try {
    const service = getCommerceService()
    let offer: OfferView | undefined
    if (command.kind === "option")
      await service.saveOption(
        itemId,
        command.groupId,
        command.id,
        command.revision,
        command.labels
      )
    else if (command.kind === "variant")
      await service.saveVariant(
        itemId,
        command.id,
        command.revision,
        command.input
      )
    else if (command.kind === "offer")
      offer = await service.saveOffer(
        itemId,
        command.id,
        command.revision,
        command.input
      )
    else return { status: "invalid" }
    return {
      status: "saved",
      offer,
      revalidationPending: !(await publishItemChanges()),
    }
  } catch (error) {
    return { status: error instanceof VariantError ? error.code : "failed" }
  }
}
export async function removeCommerce(
  locale: string,
  itemId: string,
  kind: "option" | "variant" | "offer",
  id: string,
  revision: number
): Promise<CommerceResult> {
  if (!hasLocale(locales, locale)) return { status: "invalid" }
  try {
    const service = getCommerceService()
    if (kind === "option") await service.removeOption(itemId, id, revision)
    else if (kind === "variant")
      await service.removeVariant(itemId, id, revision)
    else if (kind === "offer") await service.removeOffer(itemId, id, revision)
    else return { status: "invalid" }
    return {
      status: "deleted",
      revalidationPending: !(await publishItemChanges()),
    }
  } catch (error) {
    return { status: error instanceof VariantError ? error.code : "failed" }
  }
}
export async function retryCommercePublication(): Promise<CommerceResult> {
  try {
    const auth = getAdminAuth(),
      requestHeaders = await headers()
    const catalog = await auth.getAccess(requestHeaders, [C.catalogPublish])
    if (catalog.status !== "authorized")
      await auth.requireAccess(requestHeaders, [C.offersPublish])
    return {
      status: "saved",
      revalidationPending: !(await publishItemChanges()),
    }
  } catch {
    return { status: "failed" }
  }
}

export async function saveSimpleSku(
  locale: string,
  itemId: string,
  revision: number,
  sku: string | null
): Promise<CommerceResult> {
  if (!hasLocale(locales, locale)) return { status: "invalid" }
  try {
    await getCommerceService().saveSimpleSku(itemId, revision, sku)
    return {
      status: "saved",
      revalidationPending: !(await publishItemChanges()),
    }
  } catch (error) {
    return { status: error instanceof VariantError ? error.code : "failed" }
  }
}
export async function readSimpleSku(itemId: string) {
  try {
    return {
      ok: true as const,
      data: await getCommerceService().simpleSku(itemId),
    }
  } catch {
    return { ok: false as const }
  }
}
