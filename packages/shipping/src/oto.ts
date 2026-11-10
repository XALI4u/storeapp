import "server-only"

import { currencyScale, parseMoney } from "@workspace/money"
import type { ShippingQuoteReader, ShippingRate } from "./contracts.ts"

const endpoints = {
  live: "https://api.tryoto.com",
  sandbox: "https://staging-api.tryoto.com",
} as const
const provider = "oto"
const ratePath = "/rest/v2/checkOTODeliveryFee"

type Location = { city: string; country: string }
type QuoteInput = {
  origin: Location
  destination: Location
  currency: string
  parcel: {
    actualWeightGrams: number
    volumetricWeightGrams: number
    lengthMm: number
    widthMm: number
    heightMm: number
    count: number
  }
}

function isLocation({ city, country }: Location) {
  return city.trim().length > 0 && /^[A-Z]{2}$/.test(country)
}

function parseRate(data: unknown, currency: string): ShippingRate {
  if (
    !data ||
    typeof data !== "object" ||
    !("deliveryOptionId" in data) ||
    typeof data.deliveryOptionId !== "number" ||
    !Number.isSafeInteger(data.deliveryOptionId) ||
    data.deliveryOptionId <= 0 ||
    !("deliveryCompanyName" in data) ||
    typeof data.deliveryCompanyName !== "string" ||
    !data.deliveryCompanyName.trim() ||
    !("currency" in data) ||
    data.currency !== currency ||
    !("price" in data) ||
    typeof data.price !== "number" ||
    !Number.isFinite(data.price) ||
    data.price < 0 ||
    data.price > Number.MAX_SAFE_INTEGER / 10 ** currencyScale(currency)
  )
    throw new Error("INVALID_OTO_RATE")

  return {
    provider,
    optionId: String(data.deliveryOptionId),
    carrier: data.deliveryCompanyName,
    cost: parseMoney(String(data.price), currency),
  }
}

export function createOtoQuoteReader({
  environment,
  getAccessToken,
  fetcher = fetch,
}: {
  environment: keyof typeof endpoints
  getAccessToken: (signal?: AbortSignal) => Promise<string>
  fetcher?: typeof fetch
}): ShippingQuoteReader<QuoteInput> {
  if (!Object.hasOwn(endpoints, environment))
    throw new Error("INVALID_OTO_ENVIRONMENT")

  return {
    id: provider,
    async rates({ origin, destination, currency, parcel }, signal) {
      currencyScale(currency)
      if (
        !isLocation(origin) ||
        !isLocation(destination) ||
        ![
          parcel.actualWeightGrams,
          parcel.volumetricWeightGrams,
          parcel.lengthMm,
          parcel.widthMm,
          parcel.heightMm,
          parcel.count,
        ].every((value) => Number.isSafeInteger(value) && value > 0)
      )
        throw new Error("INVALID_OTO_QUOTE_INPUT")
      const token = await getAccessToken(signal)
      if (!token || /\s/.test(token)) throw new Error("INVALID_OTO_TOKEN")

      const response = await fetcher(endpoints[environment] + ratePath, {
        method: "POST",
        headers: {
          authorization: "Bearer " + token,
          "content-type": "application/json",
        },
        redirect: "error",
        cache: "no-store",
        signal,
        body: JSON.stringify({
          originCity: origin.city,
          originCountry: origin.country,
          destinationCity: destination.city,
          destinationCountry: destination.country,
          currency,
          weight:
            Math.max(parcel.actualWeightGrams, parcel.volumetricWeightGrams) /
            1000,
          length: parcel.lengthMm / 10,
          width: parcel.widthMm / 10,
          height: parcel.heightMm / 10,
          packageCount: parcel.count,
        }),
      })
      if (!response.ok) throw new Error("OTO_QUOTE_FAILED")
      const data: unknown = await response.json()
      if (
        !data ||
        typeof data !== "object" ||
        !("success" in data) ||
        data.success !== true ||
        !("deliveryCompany" in data) ||
        !Array.isArray(data.deliveryCompany)
      )
        throw new Error("INVALID_OTO_RESPONSE")
      return data.deliveryCompany.map((rate: unknown) =>
        parseRate(rate, currency)
      )
    },
  }
}
