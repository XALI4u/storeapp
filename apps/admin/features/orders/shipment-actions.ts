"use server"

import { randomUUID } from "node:crypto"
import { refresh } from "next/cache"
import { shipmentTriggerConfigured, triggerShipment } from "@workspace/commerce-jobs/shipment-runs"
import type { ActionFormState } from "@workspace/ui/compositions/action-form"
import { validOtoContactName } from "@workspace/shipping/oto-shipments"
import { normalizeOtoMobile } from "@workspace/shipping/oto-mobile"
import {
  queueSandboxShipment,
  readSandboxShipment,
  readQueuedSandboxShipment,
} from "@workspace/shipping/dispatch"
import { shipmentContext } from "./shipment-server"
import { shipmentView } from "./shipment-view"

function readField(form: FormData, field: string, max: number) {
  const value = form.get(field)
  if (
    typeof value !== "string" ||
    value.length > max ||
    /[\p{Cc}]/u.test(value)
  )
    return ""
  return value.trim()
}

export async function createShipment(
  id: string,
  _state: ActionFormState,
  form: FormData
): Promise<ActionFormState> {
  try {
    const context = await shipmentContext(id, true)
    if (!context?.canCreate || form.get("packed") !== "on")
      return { error: "invalid" }
    if (!shipmentTriggerConfigured()) return { error: "triggerUnavailable" }
    const { order, db } = context
    const { shipping } = order.snapshot
    if (!shipping) return { error: "invalid" }
    const { address, origin, parcel } = shipping
    if (!address || !origin || !parcel || !order.paymentReference)
      return { error: "invalid" }
    const from = {
      name: readField(form, "senderName", 120),
      phone: readField(form, "senderPhone", 20),
    }
    const to = {
      name: readField(form, "recipientName", 120),
      phone: readField(form, "recipientPhone", 20),
    }
    const pickupCode = readField(form, "pickupCode", 120)
    if (
      (!pickupCode && !validOtoContactName(from.name)) ||
      !validOtoContactName(to.name)
    )
      return { error: "invalid" }
    if (
      (!pickupCode && !normalizeOtoMobile(from.phone, origin.country)) ||
      !normalizeOtoMobile(to.phone, address.country)
    )
      return { error: "invalidPhone" }
    if (await readSandboxShipment(db, id)) return { error: "invalid" }
    const revision = await queueSandboxShipment(db, id, { kind: "create", from, to, pickupCode })
    if (revision) await triggerShipment({ id, kind: "request", revision }, revision)
    return { success: true }
  } catch {
    return { error: "failed" }
  } finally {
    refresh()
  }
}

export async function correctShipmentRecipient(
  id: string,
  _state: ActionFormState,
  form: FormData
): Promise<ActionFormState> {
  try {
    const context = await shipmentContext(id, true)
    const name = readField(form, "correctedName", 120)
    const phone = readField(form, "correctedPhone", 20)
    const shipping = context?.order.snapshot.shipping
    if (
      !context?.canCreate ||
      !shipping?.address ||
      !shipping.parcel ||
      !validOtoContactName(name) ||
      form.get("rejectionConfirmed") !== "on"
    )
      return { error: "invalid" }
    if (!normalizeOtoMobile(phone, shipping.address.country))
      return { error: "invalidPhone" }
    if (!shipmentTriggerConfigured()) return { error: "triggerUnavailable" }
    const current = shipmentView(await readSandboxShipment(context.db, id))
    if (!current?.canCorrectRecipient) return { error: "invalid" }
    const revision = await queueSandboxShipment(context.db, id, {
      kind: "correct",
      to: { name, phone },
    })
    if (revision) await triggerShipment({ id, kind: "request", revision }, revision)
    return { success: true }
  } catch {
    return { error: "failed" }
  } finally {
    refresh()
  }
}

export async function manageShipment(id: string, operation: "sync" | "cancel") {
  if (operation !== "sync" && operation !== "cancel") return false
  try {
    const context = await shipmentContext(id, true)
    if (!context || !shipmentTriggerConfigured() || !(await readSandboxShipment(context.db, id)))
      return false
    await triggerShipment({ id, kind: operation }, randomUUID())
    return true
  } catch {
    return false
  } finally {
    refresh()
  }
}

export async function retryShipmentRequest(id: string): Promise<boolean> {
  try {
    const context = await shipmentContext(id, true)
    if (!context?.canCreate || !shipmentTriggerConfigured()) return false
    const revision = await readQueuedSandboxShipment(context.db, id)
    if (!revision) return true
    await triggerShipment({ id, kind: "request", revision }, randomUUID())
    return true
  } catch {
    return false
  }
}
