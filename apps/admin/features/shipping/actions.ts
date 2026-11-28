"use server"

import { refresh } from "next/cache"
import { headers } from "next/headers"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { connectDatabase } from "@workspace/database/server"
import { ProviderConnectionError } from "@workspace/database/connections"
import { shippingVault, saveOtoConnection } from "@workspace/shipping/connections"
import { sandboxShipmentEnvironment } from "@/features/orders/shipment-server"
import {
  readShippingSettings,
  saveProductParcel,
  saveShippingSettings,
  ShippingSettingsError,
  type ShippingSettingsSection,
} from "@workspace/shipping/settings"
import type { ActionFormState } from "@workspace/ui/compositions/action-form"
import { getAdminAuth } from "@/features/auth/server"
import { getItemService } from "@/features/catalog/server"
import { getAuthConfig } from "@/server/auth-config"

export async function connectOto(revision: number, _state: ActionFormState, form: FormData) {
  const access = await getAdminAuth().getAccess(await headers(), [C.shippingWrite])
  if (access.status !== "authorized") return { error: "forbidden" }
  if (!(form instanceof FormData)) return { error: "invalid" }
  try {
    const config = getAuthConfig().database
    const vault = shippingVault(process.env)
    if (!vault || !sandboxShipmentEnvironment(config.uri)) return { error: "unavailable" }
    const { db } = await connectDatabase(config)
    const { settings } = await readShippingSettings(db)
    const oto = settings?.providers?.oto
    if (!oto) return { error: "invalid" }
    await saveOtoConnection(db, vault, revision, Object.fromEntries(form), access.userId, oto.timeoutMs)
    refresh()
    return { success: true }
  } catch (error) {
    if (error instanceof ProviderConnectionError) {
      if (error.code === "conflict") refresh()
      return { error: error.code }
    }
    return { error: "unavailable" }
  }
}

export async function updateShippingSettings(
  revision: number,
  section: ShippingSettingsSection,
  _state: ActionFormState,
  form: FormData
) {
  if (
    (await getAdminAuth().getAccess(await headers(), [C.shippingWrite]))
      .status !== "authorized"
  )
    return { error: "forbidden" }
  try {
    const { db } = await connectDatabase(getAuthConfig().database)
    await saveShippingSettings(db, revision, section, form)
    refresh()
    return { success: true }
  } catch (error) {
    if (error instanceof ShippingSettingsError && error.code === "conflict")
      refresh()
    return {
      error: error instanceof ShippingSettingsError ? error.code : "failed",
    }
  }
}

export async function updateProductParcel(
  id: string,
  _state: ActionFormState,
  form: FormData
) {
  if (
    (
      await getAdminAuth().getAccess(await headers(), [
        C.catalogRead,
        C.catalogWrite,
      ])
    ).status !== "authorized"
  )
    return { error: "forbidden" }
  try {
    if (!(await getItemService().get(id))) return { error: "invalid" }
    const { db } = await connectDatabase(getAuthConfig().database)
    await saveProductParcel(db, id, form)
    refresh()
    return { success: true }
  } catch (error) {
    return {
      error: error instanceof ShippingSettingsError ? error.code : "failed",
    }
  }
}
