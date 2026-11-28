import "server-only"

import { checkoutSimulationEnabled } from "@workspace/commerce/carts/simulation"
import { getDatabase } from "@workspace/database/server"
import { moneyFromMinor, type Money } from "@workspace/commerce/money"
import { createOrderService } from "@workspace/commerce/orders/server"
import { createMoyasarSandbox } from "@workspace/payments/moyasar"
import { paymentVault, readProviderConnection } from "@workspace/payments/provider-connections"
import {
  moyasarCheckoutMethods,
  type ApplePayConfiguration,
} from "@workspace/payments/moyasar-methods"
import { readPaymentSettings } from "@workspace/payments/settings"
import { getStoreDatabaseConfig } from "@/server/store-config"
import { getAuthConfig } from "@/server/auth-config"

export const moyasarReference = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
export const moyasarQuery = "moyasar"
export const hostedQuery = "payment"
export const hostedReference = /^[a-f0-9]{64}$/

export function sandboxCheckout() {
  if (process.env.NODE_ENV !== "development") return null
  const database = getStoreDatabaseConfig()
  if (!checkoutSimulationEnabled(database.uri, process.env)) return null
  const currency = process.env.CHECKOUT_TEST_CURRENCY
  const taxMinor = process.env.CHECKOUT_TEST_TAX_MINOR
  const shippingMinor = process.env.CHECKOUT_TEST_SHIPPING_MINOR
  try {
    return {
      database,
      tax: moneyFromMinor(taxMinor, currency),
      shipping: shippingMinor ? moneyFromMinor(shippingMinor, currency) : null,
    }
  } catch {
    return null
  }
}

export async function moyasarSandbox(checkout = sandboxCheckout()) {
  if (!checkout) return null
  const connection = await readProviderConnection(
    getDatabase(checkout.database).db, paymentVault(process.env), "moyasar"
  )
  if (!connection) return null
  return {
    ...checkout,
    publishableKey: connection.publishableKey,
    webhookSecret: connection.webhookSecret,
    stcPay: connection.stcPay === "on",
    applePay: applePayAccount(connection),
    gateway: createMoyasarSandbox({ secretKey: connection.secretKey }),
  }
}

export function sandboxOrders(
  config: Pick<NonNullable<ReturnType<typeof sandboxCheckout>>, "database">
): ReturnType<typeof createOrderService> {
  return createOrderService({
    ...getDatabase(config.database),
    env: process.env,
  })
}

function applePayAccount({
  applePay, applePayOrigin: origin, applePayCountry: country, applePayLabel: label,
}: Record<"applePay" | "applePayOrigin" | "applePayCountry" | "applePayLabel", string>): ApplePayConfiguration | null {
  if (
    applePay !== "on" ||
    !origin?.startsWith("https://") ||
    origin !== getAuthConfig().origin ||
    !country ||
    !/^[A-Z]{2}$/.test(country) ||
    !label?.trim()
  )
    return null
  return { origin, country, label: label.trim() }
}

export async function sandboxPaymentMethods(
  config: NonNullable<ReturnType<typeof sandboxCheckout>>,
  connection?: Awaited<ReturnType<typeof moyasarSandbox>>
) {
  const moyasar = connection === undefined ? await moyasarSandbox(config) : connection
  if (!moyasar) return { methods: [], applePay: null }
  const { db } = getDatabase(config.database)
  const { settings } = await readPaymentSettings(db)
  return moyasarCheckoutMethods(settings, config.tax.currency, {
    stcPay: moyasar.stcPay,
    applePay: moyasar.applePay,
  })
}

export function sandboxTotal(
  subtotal: Money,
  { shipping, tax }: { shipping: Money | null | undefined; tax: Money }
) {
  if (
    shipping === null ||
    (shipping && subtotal.currency !== shipping.currency) ||
    subtotal.currency !== tax.currency
  )
    return null
  const total =
    BigInt(subtotal.minor) +
    (shipping ? BigInt(shipping.minor) : 0n) +
    BigInt(tax.minor)
  if (total <= 0n) return null
  return moneyFromMinor(total.toString(), subtotal.currency)
}
