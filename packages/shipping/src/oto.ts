import "server-only"

import { currencyScale, parseMoney } from "@workspace/commerce/money"
import {
  validateShippingRateInput,
  type ShippingQuoteReader,
  type ShippingRate,
} from "./contracts.ts"
import { createOtoAuth } from "./oto-auth.ts"

const endpoints = {
  live: "https://api.tryoto.com",
  sandbox: "https://staging-api.tryoto.com",
} as const
const provider = "oto"
const ratePath = "/rest/v2/checkOTODeliveryFee"
const refreshPath = "/rest/v2/refreshToken"
// Node timers accept delays up to a signed 32-bit integer.
const maxTimeoutMs = 2 ** 31 - 1

function parseRate(
  data: unknown,
  currency: string,
  accountCurrency: string
): ShippingRate {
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
    ("currency" in data ? data.currency : accountCurrency) !== currency ||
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
    carrier: data.deliveryCompanyName.trim(),
    ...("deliveryOptionName" in data &&
      typeof data.deliveryOptionName === "string" &&
      data.deliveryOptionName.trim() && {
        serviceName: data.deliveryOptionName.trim(),
      }),
    cost: parseMoney(String(data.price), currency),
  }
}

export function createOtoQuoteReader({
  environment,
  accountCountry,
  accountCurrency,
  refreshToken,
  timeoutMs,
  fetcher = fetch,
}: {
  environment: keyof typeof endpoints
  accountCountry: string
  accountCurrency: string
  refreshToken: string
  timeoutMs: number
  fetcher?: typeof fetch
}): ShippingQuoteReader {
  if (
    !Object.hasOwn(endpoints, environment) ||
    !/^[A-Z]{2}$/.test(accountCountry) ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs <= 0 ||
    timeoutMs > maxTimeoutMs
  )
    throw new Error("INVALID_OTO_CONFIG")
  currencyScale(accountCurrency)

  function post(
    path: string,
    body: string,
    signal: AbortSignal,
    token?: string
  ) {
    return fetcher(endpoints[environment] + path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: "Bearer " + token } : {}),
      },
      redirect: "error",
      cache: "no-store",
      signal,
      body,
    })
  }

  const auth = createOtoAuth({
    refreshToken,
    refresh: (body) => post(refreshPath, body, AbortSignal.timeout(timeoutMs)),
  })
  return {
    id: provider,
    async rates(input, signal) {
      signal?.throwIfAborted()
      validateShippingRateInput(input)
      const { origin, destination, currency, parcel } = input
      // This endpoint documents city strings and account-based coverage.
      if (
        origin.country !== accountCountry ||
        destination.country !== accountCountry
      )
        throw new Error("OTO_ROUTE_UNSUPPORTED")

      const token = await auth.getToken(timeoutMs)
      signal?.throwIfAborted()
      const deadline = AbortSignal.timeout(timeoutMs)
      const body = JSON.stringify({
        originCity: origin.city,
        destinationCity: destination.city,
        currency,
        weight:
          Math.max(parcel.actualWeightGrams, parcel.volumetricWeightGrams) /
          1000,
        length: parcel.lengthMm / 10,
        width: parcel.widthMm / 10,
        height: parcel.heightMm / 10,
        packageCount: parcel.count,
        deliveryType: "toCustomerDoorstep",
      })
      const response = await post(
        ratePath,
        body,
        signal ? AbortSignal.any([signal, deadline]) : deadline,
        token.value
      )
      if (response.status === 401) auth.invalidate(token)
      if (!response.ok) throw new Error("OTO_QUOTE_FAILED")
      const data: unknown = await response.json().catch(() => undefined)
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
        parseRate(rate, currency, accountCurrency)
      )
    },
  }
}
