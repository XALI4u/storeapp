import "server-only"

import { createOtoAuth } from "./oto-auth.ts"
import { normalizeOtoMobile } from "./oto-mobile.ts"
import type { ShippingAddress, ShippingParcel } from "./contracts.ts"
import type { Money } from "@workspace/commerce/money"

const base = "https://staging-api.tryoto.com/rest/v2/"

export function otoStatusIsCancelled(state: string) {
  return (
    state === "shipmentCancelled" ||
    state === "shipmentCanceled" ||
    state === "cancelled" ||
    state === "canceled"
  )
}

type Contact = { name: string; phone: string }

export function validOtoContactName(name: string) {
  return (
    name
      .trim()
      .split(/\s+/u)
      .filter((word) => /\p{L}/u.test(word)).length >= 2
  )
}
export type OtoOrderInput = {
  reference: string
  origin: ShippingAddress
  address: ShippingAddress
  parcel: ShippingParcel
  from: Contact
  to: Contact
  pickupCode?: string
  total: Money
  shipping: Money
  lines: readonly {
    offerId: string
    name: string
    quantity: number
    unitPrice: Money
  }[]
}

export class OtoShipmentError extends Error {
  readonly rejected: boolean
  constructor(rejected: boolean) {
    super(rejected ? "OTO_REQUEST_REJECTED" : "OTO_RESPONSE_UNCERTAIN")
    this.rejected = rejected
  }
}

function field(data: Record<string, unknown>, key: string) {
  const value = data[key]
  return typeof value === "string" ? value.trim() || undefined : undefined
}

function major(money: Money) {
  const minor = Number(money.minor)
  if (!Number.isSafeInteger(minor) || minor < 0)
    throw new Error("INVALID_SHIPMENT_MONEY")
  return minor / 10 ** money.scale
}

function parcelFields(parcel: ShippingParcel) {
  return {
    packageWeight: (parcel.actualWeightGrams * parcel.count) / 1000,
    boxLength: parcel.lengthMm / 10,
    boxWidth: parcel.widthMm / 10,
    boxHeight: parcel.heightMm / 10,
    packageCount: parcel.count,
  }
}

export function createOtoSandboxShipments({
  refreshToken,
  timeoutMs,
  fetcher = fetch,
}: {
  refreshToken: string
  timeoutMs: number
  fetcher?: typeof fetch
}) {
  async function request(path: string, input?: object, token?: string) {
    return fetcher(base + path, {
      method: input ? "POST" : "GET",
      headers: {
        accept: path === "printLabel" ? "application/pdf" : "application/json",
        ...(input && { "content-type": "application/json" }),
        ...(token && { authorization: "Bearer " + token }),
      },
      ...(input && { body: JSON.stringify(input) }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    })
  }
  const auth = createOtoAuth({
    refreshToken,
    refresh: (body) => request("refreshToken", JSON.parse(body)),
  })
  async function call(path: string, input?: object, allowMissing = false) {
    const token = await auth.getToken(timeoutMs)
    const response = await request(path, input, token.value)
    if (response.status === 401) auth.invalidate(token)
    const data: unknown = await response.json().catch(() => null)
    if (!data || typeof data !== "object" || !("success" in data))
      throw new OtoShipmentError(false)
    const result = data as Record<string, unknown>
    if (
      allowMissing &&
      response.status === 400 &&
      result.otoErrorCode === "OTO1001"
    )
      return null
    if (!response.ok || result.success !== true)
      throw new OtoShipmentError(
        response.status === 400 &&
          result.success === false &&
          (path === "cancelShipment" || result.otoErrorCode === "OTO1010")
      )
    return result
  }

  return {
    async verifyConnection() {
      await auth.getToken(timeoutMs)
    },
    async status(reference: string) {
      const data = await call("orderStatus", { orderId: reference }, true)
      if (!data) return null
      const state = field(data, "status")
      if (!state || data.orderId !== reference)
        throw new OtoShipmentError(false)
      const shipmentId = field(data, "shipmentId")
      return {
        state,
        otoOrderId: field(data, "otoId"),
        shipmentId,
        tracking:
          field(data, "dcTrackingNumber") ?? field(data, "trackingNumber"),
        cancelled: otoStatusIsCancelled(state),
      }
    },
    async register(input: OtoOrderInput) {
      if (
        !validOtoContactName(input.to.name) ||
        (!input.pickupCode && !validOtoContactName(input.from.name))
      )
        throw new OtoShipmentError(true)
      const { origin, address, from, to, parcel } = input
      const senderMobile = normalizeOtoMobile(from.phone, origin.country)
      const recipientMobile = normalizeOtoMobile(to.phone, address.country)
      if (!recipientMobile || (!input.pickupCode && !senderMobile))
        throw new OtoShipmentError(true)
      const subtotal = input.lines.reduce(
        (sum, line) =>
          sum + BigInt(line.unitPrice.minor) * BigInt(line.quantity),
        0n
      )
      await call("createOrder", {
        orderId: input.reference,
        createShipment: false,
        payment_method: "paid",
        amount: major(input.total),
        amount_due: 0,
        currency: input.total.currency,
        shippingAmount: major(input.shipping),
        subtotal: major({ ...input.total, minor: subtotal.toString() }),
        ...parcelFields(parcel),
        ...(input.pickupCode
          ? { pickupLocationCode: input.pickupCode }
          : {
              senderInformation: {
                senderId: input.reference,
                senderFullName: from.name,
                senderMobile,
                senderCountry: origin.country,
                senderCity: origin.city,
                senderAddressLine: origin.street,
                senderPostcode: origin.postalCode,
              },
            }),
        customer: {
          name: to.name,
          mobile: recipientMobile,
          country: address.country,
          city: address.city,
          address: address.street,
          postcode: address.postalCode,
        },
        items: input.lines.map((line) => ({
          name: line.name,
          price: major(line.unitPrice),
          quantity: line.quantity,
          sku: line.offerId,
        })),
      })
    },
    async correctRecipient(
      reference: string,
      address: ShippingAddress,
      parcel: ShippingParcel,
      recipient: Contact,
      pickupCode?: string
    ) {
      const mobile = normalizeOtoMobile(recipient.phone, address.country)
      if (!validOtoContactName(recipient.name) || !mobile)
        throw new OtoShipmentError(true)
      const data = await call(
        "orderDetails?orderId=" + encodeURIComponent(reference)
      )
      if (data?.orderId !== reference) throw new OtoShipmentError(false)
      await call("updateOrder", {
        orderId: reference,
        ...parcelFields(parcel),
        pickupLocationCode:
          pickupCode ??
          (typeof data.pickupLocation === "string" && data.pickupLocation.trim()
            ? data.pickupLocation
            : reference),
        customer: {
          name: recipient.name,
          mobile,
          country: address.country,
          city: address.city,
          address: address.street,
          postcode: address.postalCode,
        },
      })
    },
    async create(reference: string, optionId: string) {
      const deliveryOptionId = Number(optionId)
      if (
        !/^\d+$/.test(optionId) ||
        !Number.isSafeInteger(deliveryOptionId) ||
        deliveryOptionId < 1
      )
        throw new OtoShipmentError(true)
      await call("createShipment", { orderId: reference, deliveryOptionId })
    },
    async cancel(reference: string, shipmentId: string) {
      await call("cancelShipment", { orderId: reference, shipmentId })
    },
    async label(reference: string) {
      const token = await auth.getToken(timeoutMs)
      const response = await request(
        "printLabel",
        { orderId: reference, type: "awb", returnURL: false },
        token.value
      )
      if (response.status === 401) auth.invalidate(token)
      if (
        !response.ok ||
        response.headers.get("content-type")?.split(";")[0] !==
          "application/pdf"
      )
        throw new OtoShipmentError(false)
      const pdf = await response.arrayBuffer()
      if (new TextDecoder().decode(pdf.slice(0, 5)) !== "%PDF-")
        throw new OtoShipmentError(false)
      return pdf
    },
  }
}
