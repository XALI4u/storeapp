"use server"

import { refresh } from "next/cache"
import { headers } from "next/headers"
import { CAPABILITIES } from "@workspace/auth/access"
import { connectDatabase } from "@workspace/database/server"
import { requestPaymentAdmin } from "@workspace/payments/payment-admin"
import { isConnectedProvider, providerFields, type ConnectedProvider } from "@workspace/payments/provider-connections"
import {
  PaymentSettingsError,
  savePaymentSettings,
} from "@workspace/payments/settings"
import { getAdminAuth } from "@/features/auth/server"
import { getAuthConfig } from "@/server/auth-config"

export async function connectPaymentProvider(
  provider: ConnectedProvider, revision: number, _state: unknown, form: FormData
) {
  const access = await getAdminAuth().getAccess(await headers(), [CAPABILITIES.paymentsWrite])
  if (access.status !== "authorized") return { error: "forbidden" }
  if (!isConnectedProvider(provider) || !(form instanceof FormData))
    return { error: "invalid" }
  const { secrets, options } = providerFields[provider]
  const fields: Record<string, string> = {}
  for (const key of [...secrets, ...options, "verificationReference"]) {
    const value = form.get(key)
    if (value !== null && typeof value !== "string") return { error: "invalid" }
    fields[key] = value ?? ""
  }
  try {
    const result = await requestPaymentAdmin(process.env, {
      operation: "configure-provider", provider, actor: access.userId, revision, fields,
    })
    if (result === "saved" || result === "conflict") refresh()
    return result === "saved" ? { success: true } : { error: result }
  } catch {
    return { error: "unavailable" }
  }
}

export async function connectStripe(
  revision: number,
  _state: unknown,
  form: FormData
) {
  const access = await getAdminAuth().getAccess(await headers(), [
    CAPABILITIES.paymentsWrite,
  ])
  if (access.status !== "authorized") return { error: "forbidden" }
  if (!(form instanceof FormData)) return { error: "invalid" }
  const secretKey = form.get("secretKey")
  const webhookSecret = form.get("webhookSecret")
  const currencies = form.get("currencies")
  const apiVersion = form.get("apiVersion")
  if (
    typeof secretKey !== "string" ||
    typeof webhookSecret !== "string" ||
    typeof currencies !== "string" ||
    typeof apiVersion !== "string"
  )
    return { error: "invalid" }
  try {
    const result = await requestPaymentAdmin(process.env, {
      operation: "configure-stripe",
      actor: access.userId,
      revision,
      secretKey: secretKey.trim(),
      webhookSecret: webhookSecret.trim(),
      currencies,
      apiVersion: apiVersion.trim(),
    })
    if (result !== "saved") {
      if (result === "conflict") refresh()
      return { error: result }
    }
    refresh()
    return { success: true }
  } catch {
    return { error: "unavailable" }
  }
}

export async function saveGatewaySelection(revision: number, form: FormData) {
  const access = await getAdminAuth().getAccess(await headers(), [
    CAPABILITIES.paymentsWrite,
  ])
  if (access.status !== "authorized") return "forbidden" as const
  if (!(form instanceof FormData)) return "invalid" as const
  const primary = form.getAll("primary")
  if (primary.length !== 1 || typeof primary[0] !== "string")
    return "invalid" as const
  try {
    const { db } = await connectDatabase(getAuthConfig().database)
    await savePaymentSettings(db, revision, {
      primary: primary[0] || null,
      methods: form.getAll("method"),
      addons: form.getAll("addon"),
    })
    refresh()
    return "saved" as const
  } catch (error) {
    if (!(error instanceof PaymentSettingsError)) return "failed" as const
    if (error.code === "conflict") refresh()
    return error.code
  }
}
