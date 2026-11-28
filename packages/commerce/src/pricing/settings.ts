import "server-only"
import type { Db } from "mongodb"
import { REGION_CODES } from "@workspace/commerce/markets"
import { currencyScale } from "@workspace/commerce/money"
import { PriceError, type StorePricingSettings } from "./contracts.ts"
import { priceRecords, priceState } from "./records.ts"

export async function readPricingSettings(db: Db) {
  const state = await priceState(db).findOne({ _id: "prices" })
  return state
    ? { settings: state.settings ?? null, revision: state.revision }
    : null
}

export async function writePricingSettings(
  db: Db,
  revision: number,
  input: StorePricingSettings
) {
  if (
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !REGION_CODES.some((code) => code === input?.country)
  )
    throw new PriceError("invalid")
  try {
    currencyScale(input.currency)
  } catch {
    throw new PriceError("invalid")
  }
  const incompatible = await priceRecords(db).findOne(
    { enabled: true, currency: { $ne: input.currency } },
    { projection: { _id: 1 } }
  )
  if (incompatible) throw new PriceError("conflict")
  const updated = await priceState(db).updateOne(
    {
      _id: "prices",
      revision,
      $or: [
        { settings: { $exists: false } },
        { "settings.currency": input.currency },
      ],
    },
    {
      $set: {
        settings: { country: input.country, currency: input.currency },
        revalidationPending: true,
      },
      $inc: { revision: 1 },
    }
  )
  if (!updated.matchedCount) throw new PriceError("conflict")
}
