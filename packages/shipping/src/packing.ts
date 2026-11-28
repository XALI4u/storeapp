import type { ShippingParcel } from "./contracts.ts"
import type { ParcelMeasurements } from "./settings.ts"

export function packIdenticalUnits(
  lines: readonly { itemId: string; quantity: number }[],
  measurements: ReadonlyMap<string, ParcelMeasurements>,
  volumetricDivisor: number
): ShippingParcel | null {
  const first = lines[0]
  if (
    !first ||
    !Number.isSafeInteger(volumetricDivisor) ||
    volumetricDivisor <= 0
  )
    return null
  const parcel = measurements.get(first.itemId)
  if (!parcel) return null
  const { weightGrams, lengthMm, widthMm, heightMm } = parcel
  if (
    ![weightGrams, lengthMm, widthMm, heightMm].every(
      (n) => Number.isSafeInteger(n) && n > 0
    )
  )
    return null

  let count = 0
  for (const line of lines) {
    const next = measurements.get(line.itemId)
    if (
      !next ||
      next.weightGrams !== weightGrams ||
      next.lengthMm !== lengthMm ||
      next.widthMm !== widthMm ||
      next.heightMm !== heightMm ||
      !Number.isSafeInteger(line.quantity) ||
      line.quantity <= 0
    )
      return null
    count += line.quantity
  }

  // mm³ and grams cancel the two factors of 1000 in cm³/kg.
  const volume = BigInt(lengthMm) * BigInt(widthMm) * BigInt(heightMm)
  const divisor = BigInt(volumetricDivisor)
  const volumetricWeightGrams = Number((volume + divisor - 1n) / divisor)
  if (
    !Number.isSafeInteger(count) ||
    !Number.isSafeInteger(volumetricWeightGrams)
  )
    return null
  return {
    actualWeightGrams: weightGrams,
    volumetricWeightGrams,
    lengthMm,
    widthMm,
    heightMm,
    count,
  }
}
