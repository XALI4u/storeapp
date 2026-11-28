"use server"

import { headers } from "next/headers"
import { revalidatePath } from "next/cache"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { ITEM_LIMITS } from "@workspace/commerce/catalog/items"
import { connectDatabase } from "@workspace/database/server"
import { parseMoney } from "@workspace/commerce/money"
import {
  saveSubscriptionPlan,
  saveSubscriptionService,
  subscriptionIdentifier,
  type SubscriptionRenewalChange,
} from "@workspace/commerce/orders/subscriptions"
import { requestPaymentAdmin } from "@workspace/payments/payment-admin"
import { readPricingSettings } from "@workspace/commerce/pricing/settings"
import { storefrontLocales } from "@workspace/themes/site"
import { getAdminAuth } from "@/features/auth/server"
import { getAuthConfig } from "@/server/auth-config"
import { routes } from "@/config/routes"

export async function manageSubscription(
  id: string,
  change: SubscriptionRenewalChange
) {
  const access = await getAdminAuth().getAccess(await headers(), [
    C.ordersRead,
    C.paymentsWrite,
  ])
  if (access.status !== "authorized") return false
  try {
    return (
      (await requestPaymentAdmin(process.env, {
        operation: "manage-stripe",
        actor: access.userId,
        id,
        change,
      })) === "saved"
    )
  } catch {
    return false
  }
}

export async function updateSubscriptionPlan(
  selection: { serviceId: string; planId: string | null; revision: number },
  _state: unknown,
  data: FormData
) {
  const access = await getAdminAuth().getAccess(await headers(), [
    C.catalogWrite,
    C.catalogPublish,
    C.pricingWrite,
  ])
  if (access.status !== "authorized") return { error: "forbidden" }
  if (
    !(data instanceof FormData) ||
    !selection ||
    !subscriptionIdentifier(selection.serviceId) ||
    (selection.planId !== null && !subscriptionIdentifier(selection.planId)) ||
    !Number.isSafeInteger(selection.revision) ||
    selection.revision < 1
  )
    return { error: "invalid" }
  const { db } = await connectDatabase(getAuthConfig().database)
  const currency = (await readPricingSettings(db))?.settings?.currency
  const amount = data.get("price")
  const status = data.get("status")
  if (
    !currency ||
    typeof amount !== "string" ||
    (status !== "published" && status !== "draft")
  )
    return { error: "invalid" }
  const translations: Record<
    string,
    { name: string; description: string; content: string }
  > = {}
  for (const locale of storefrontLocales) {
    const name = data.get(`${locale}:name`)
    const description = data.get(`${locale}:description`)
    const content = data.get(`${locale}:content`)
    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.length > ITEM_LIMITS.name ||
      typeof description !== "string" ||
      description.length > ITEM_LIMITS.description ||
      typeof content !== "string" ||
      !content.trim() ||
      content.length > ITEM_LIMITS.description
    )
      return { error: "invalid" }
    translations[locale] = {
      name: name.trim(),
      description: description.trim(),
      content: content.trim(),
    }
  }
  try {
    await saveSubscriptionPlan(db, selection, {
      price: parseMoney(amount.trim(), currency),
      translations,
      published: status === "published",
    })
  } catch (error) {
    if (error instanceof Error && error.message === "SUBSCRIPTION_PLAN_LIMIT")
      return { error: "limit" }
    return { error: "failed" }
  }
  revalidatePath(routes.subscriptions)
  return { success: true }
}

export async function updateSubscriptionService(
  serviceId: string | null,
  revision: number,
  _state: unknown,
  data: FormData
) {
  const access = await getAdminAuth().getAccess(await headers(), [
    C.catalogWrite,
    C.catalogPublish,
    C.pricingWrite,
  ])
  if (access.status !== "authorized") return { error: "forbidden" }
  if (
    !(data instanceof FormData) ||
    (serviceId !== null && !subscriptionIdentifier(serviceId)) ||
    !Number.isSafeInteger(revision)
  )
    return { error: "invalid" }
  const names: Record<string, string> = {}
  for (const locale of storefrontLocales) {
    const name = data.get(locale)
    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.length > ITEM_LIMITS.name
    )
      return { error: "invalid" }
    names[locale] = name.trim()
  }
  try {
    const { db } = await connectDatabase(getAuthConfig().database)
    await saveSubscriptionService(db, { id: serviceId, revision, names })
  } catch {
    return { error: "failed" }
  }
  revalidatePath(routes.subscriptions)
  return { success: true }
}
