import "server-only"

import { REGION_CODES } from "@workspace/commerce/markets"
import { currencyScale } from "@workspace/commerce/money"
import { MongoServerError, type ClientSession, type Db } from "mongodb"
import type { ShippingAddress } from "./contracts.ts"
export type { ShippingAddress } from "./contracts.ts"

export const PARCEL_FIELDS = ["weightGrams", "lengthMm", "widthMm", "heightMm"] as const
export type ParcelMeasurements = Record<(typeof PARCEL_FIELDS)[number], number>

type ShippingSettings = {
  origin?: ShippingAddress
  providers?: {
    oto?: {
      enabled: boolean
      accountCurrency: string
      volumetricDivisor: number
      timeoutMs: number
      quoteValiditySeconds: number
    }
  }
}
export type ShippingSettingsSection = "origin" | "oto"
type SettingsRow = { _id: string; revision: number; settings?: ShippingSettings }
const settingsId = "store"

export class ShippingSettingsError extends Error {
  readonly code: "invalid" | "conflict"
  constructor(code: ShippingSettingsError["code"]) {
    super(code)
    this.code = code
  }
}

function text(value: unknown, max: number) {
  const normalized = typeof value === "string" ? value.trim() : ""
  if (!normalized || normalized.length > max || /[\p{Cc}]/u.test(normalized))
    throw new ShippingSettingsError("invalid")
  return normalized
}

export function readShippingAddress(
  fields: FormData,
  country: string
): ShippingAddress {
  return validateShippingAddress({
    country,
    city: fields.get("city"),
    street: fields.get("street"),
    postalCode: fields.get("postalCode"),
  })
}

export function validateShippingAddress({
  country,
  city,
  street,
  postalCode,
}: {
  country: string
  city: unknown
  street: unknown
  postalCode: unknown
}): ShippingAddress {
  if (!REGION_CODES.includes(country))
    throw new ShippingSettingsError("invalid")
  return {
    country,
    city: text(city, 120),
    street: text(street, 240),
    postalCode: text(postalCode, 24),
  }
}

export function positiveInteger(value: unknown) {
  const number =
    typeof value === "string" && /^\d+$/.test(value) ? Number(value) : NaN
  if (!Number.isSafeInteger(number) || number <= 0)
    throw new ShippingSettingsError("invalid")
  return number
}

function settings(db: Db) {
  return db.collection<SettingsRow>("shippingSettings")
}

export async function readShippingSettings(db: Db, session?: ClientSession) {
  const row = await settings(db).findOne({ _id: settingsId }, { session })
  return row
    ? { revision: row.revision, settings: row.settings ?? null }
    : { revision: 0, settings: null }
}

function readOtoSettings(form: FormData) {
  const enabled = form.get("otoEnabled") === "on"
  if (
    !enabled &&
    !form.get("accountCurrency") &&
    !form.get("volumetricDivisor") &&
    !form.get("timeoutMs") &&
    !form.get("quoteValiditySeconds")
  )
    return undefined
  const accountCurrency = text(form.get("accountCurrency"), 3)
  try {
    currencyScale(accountCurrency)
  } catch {
    throw new ShippingSettingsError("invalid")
  }
  const timeoutMs = positiveInteger(form.get("timeoutMs"))
  const quoteValiditySeconds = positiveInteger(form.get("quoteValiditySeconds"))
  if (
    timeoutMs > 2 ** 31 - 1 ||
    quoteValiditySeconds * 1000 > 8.64e15 - Date.now()
  )
    throw new ShippingSettingsError("invalid")
  return {
    enabled,
    accountCurrency,
    timeoutMs,
    quoteValiditySeconds,
    volumetricDivisor: positiveInteger(form.get("volumetricDivisor")),
  }
}

export async function saveShippingSettings(
  db: Db,
  revision: number,
  section: ShippingSettingsSection,
  form: FormData
) {
  if (!Number.isSafeInteger(revision) || revision < 0)
    throw new ShippingSettingsError("invalid")
  if (section !== "origin" && section !== "oto")
    throw new ShippingSettingsError("invalid")
  const oto = section === "oto" ? readOtoSettings(form) : undefined
  const update =
    section === "origin"
      ? {
          $set: {
            "settings.origin": readShippingAddress(
              form,
              String(form.get("country"))
            ),
          },
        }
      : oto
        ? { $set: { "settings.providers.oto": oto } }
        : { $unset: { "settings.providers.oto": "" as const } }
  try {
    const result = await settings(db).updateOne(
      { _id: settingsId, revision },
      { ...update, $inc: { revision: 1 } },
      { upsert: revision === 0 }
    )
    if (result.matchedCount || result.upsertedCount) return
  } catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== 11000)
      throw error
  }
  throw new ShippingSettingsError("conflict")
}

function parcels(db: Db) {
  return db.collection<{ _id: string; measurements: ParcelMeasurements }>(
    "productParcels"
  )
}

export async function readProductParcels(
  db: Db,
  ids: string[],
  session?: ClientSession
) {
  const rows = await parcels(db)
    .find({ _id: { $in: ids } }, { session })
    .toArray()
  return new Map(rows.map(({ _id, measurements }) => [_id, measurements]))
}

export async function saveProductParcel(
  db: Db,
  itemId: string,
  form: FormData,
  session?: ClientSession
) {
  const measurements: ParcelMeasurements = {
    weightGrams: positiveInteger(form.get("weightGrams")),
    lengthMm: positiveInteger(form.get("lengthMm")),
    widthMm: positiveInteger(form.get("widthMm")),
    heightMm: positiveInteger(form.get("heightMm")),
  }
  await parcels(db).updateOne(
    { _id: itemId },
    { $set: { measurements } },
    { upsert: true, session }
  )
}
