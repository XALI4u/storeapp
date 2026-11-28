import "server-only"

import {
  decimalMoney,
  moneyFromMinor,
  parseMoney,
  type Money,
} from "@workspace/commerce/money"
import type { PaymentReader } from "./contracts.ts"
import { isRecord, lookup, paymentUuid } from "./lookup.ts"
import { createStripeReader, stripeApiAmount, stripeMoney } from "./stripe.ts"

import type { HostedProvider } from "./gateways.ts"
export type { HostedProvider } from "./gateways.ts"
export type HostedInput = {
  reference: string
  total: Money
  shipping?: Money
  tax: Money
  description: string
  locale: "ar" | "en"
  returnUrl: string
  cancelUrl?: string
  email: string
  contact?: {
    firstName: string
    lastName: string
    phone: string
    region?: string
    addressLine2?: string
  }
  risk?: {
    registeredAt: Date
    count: number
    first: Date | null
    last: Date | null
  }
  address?: {
    street: string
    city: string
    postalCode: string
    country: string
  }
  lines: readonly {
    offerId: string
    name: string
    quantity: number
    unitPrice: Money
    sku?: string
    category?: string
  }[]
}
type Session = { reference: string; url: string } | null
export type StartHostedCheckout = (input: HostedInput) => Promise<Session>
type Stripe = { secretKey: string; apiVersion?: string }
type Tabby = {
  secretKey: string
  region: "sa" | "global"
  merchantCode: string
}

const stripeSessions = "https://api.stripe.com/v1/checkout/sessions"
export const stripeSessionId = /^cs_test_[A-Za-z0-9]+$/
// Default session expiry and minimum idempotency-key retention in Stripe Checkout.
export const stripeSubscriptionSessionWindowMs = 24 * 60 * 60 * 1000
const tabbyBase = { sa: "https://api.tabby.sa", global: "https://api.tabby.ai" }
const tamaraSandboxCheckout = "https://api-sandbox.tamara.co/checkout"

export function checkoutUrl(provider: HostedProvider, value: unknown) {
  const url = typeof value === "string" ? URL.parse(value) : null
  const hosts = {
    stripe: ["checkout.stripe.com"],
    tabby: ["checkout.tabby.ai", "checkout.tabby.sa"],
    tamara: ["checkout-sandbox.tamara.co", "checkout.tamara.co"],
  }
  if (
    !url ||
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    !hosts[provider].includes(url.hostname)
  )
    throw new Error("INVALID_HOSTED_CHECKOUT_URL")
  return url.href
}

export function stripeHeaders({ secretKey, apiVersion }: Stripe) {
  if (!/^(?:sk|rk)_test_\S+$/.test(secretKey))
    throw new Error("STRIPE_TEST_KEY_REQUIRED")
  if (apiVersion && !/^\d{4}-\d{2}-\d{2}(?:\.[a-z]+)?$/.test(apiVersion))
    throw new Error("INVALID_STRIPE_VERSION")
  return {
    authorization: "Bearer " + secretKey,
    ...(apiVersion && { "stripe-version": apiVersion }),
  }
}

type StripeCheckoutInput = Pick<
  HostedInput,
  "reference" | "total" | "description" | "locale" | "returnUrl" | "cancelUrl" | "email"
>

export function startStripeCheckout(
  config: Stripe,
  input: HostedInput,
  fetcher = fetch
): Promise<Session> {
  return startStripeSession(config, input, "payment", fetcher)
}

export async function startStripeSubscriptionCheckout(
  config: Stripe,
  input: StripeCheckoutInput & { subscriptionId: string },
  fetcher = fetch
): Promise<Session> {
  if (!paymentUuid.test(input.subscriptionId))
    throw new Error("INVALID_SUBSCRIPTION_REFERENCE")

  return startStripeSession(config, input, "subscription", fetcher, {
    "line_items[0][price_data][recurring][interval]": "month",
    "subscription_data[metadata][store_subscription_id]": input.subscriptionId,
  })
}

async function startStripeSession(
  config: Stripe,
  input: StripeCheckoutInput,
  mode: "payment" | "subscription",
  fetcher: typeof fetch,
  additionalFields?: Record<string, string>
): Promise<Session> {
  const currency = input.total.currency.toLowerCase()
  const amount = stripeApiAmount(input.total)
  const body = new URLSearchParams({
    mode,
    "payment_method_types[0]": "card",
    "wallet_options[link][display]": "never",
    success_url: input.returnUrl,
    cancel_url: input.cancelUrl ?? input.returnUrl,
    client_reference_id: input.reference,
    customer_email: input.email,
    // Arabic is not a Stripe Checkout locale. Use the provider's browser negotiation.
    locale: input.locale === "ar" ? "auto" : input.locale,
    ...(mode === "payment" && {
      // Stripe requires at least 30 minutes from session creation.
      expires_at: String(Math.floor(Date.now() / 1000) + 31 * 60),
    }),
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": currency,
    "line_items[0][price_data][unit_amount]": String(amount),
    "line_items[0][price_data][product_data][name]": input.description,
    ...additionalFields,
  })
  const response = await fetcher(stripeSessions, {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
    headers: {
      ...stripeHeaders(config),
      "content-type": "application/x-www-form-urlencoded",
      "idempotency-key": input.reference,
    },
    body,
  })
  if (!response.ok) throw new Error("STRIPE_CHECKOUT_UNCONFIRMED")
  const data: unknown = await response.json()
  if (
    !isRecord(data) ||
    data.object !== "checkout.session" ||
    data.mode !== mode ||
    data.livemode !== false ||
    data.client_reference_id !== input.reference ||
    data.currency !== currency ||
    data.amount_total !== amount ||
    data.status !== "open" ||
    typeof data.id !== "string" ||
    !stripeSessionId.test(data.id)
  )
    throw new Error("INVALID_STRIPE_CHECKOUT")
  return { reference: data.id, url: checkoutUrl("stripe", data.url) }
}

export function createStripeCheckoutReader(
  config: Stripe & { fetcher?: typeof fetch }
): PaymentReader {
  const headers = stripeHeaders(config)
  const intent = createStripeReader(config)
  return {
    id: "stripe",
    async read(reference, signal) {
      if (!stripeSessionId.test(reference))
        throw new Error("INVALID_STRIPE_SESSION")
      const session = await lookup(
        config.fetcher ?? fetch,
        stripeSessions + "/" + reference,
        headers,
        "STRIPE",
        signal
      )
      if (
        !isRecord(session) ||
        session.id !== reference ||
        session.object !== "checkout.session" ||
        session.mode !== "payment" ||
        session.livemode !== false ||
        typeof session.currency !== "string" ||
        !/^[a-z]{3}$/.test(session.currency)
      )
        throw new Error("INVALID_STRIPE_SESSION")
      const amount = stripeMoney(
        session.amount_total,
        session.currency.toUpperCase()
      )
      if (
        session.status === "complete" &&
        session.payment_status === "paid" &&
        typeof session.payment_intent === "string"
      ) {
        const payment = await intent.read(session.payment_intent, signal)
        if (
          payment.amount.minor !== amount.minor ||
          payment.amount.currency !== amount.currency
        )
          throw new Error("STRIPE_SESSION_PAYMENT_MISMATCH")
        return { ...payment, reference }
      }
      const zero = moneyFromMinor("0", amount.currency)
      return {
        provider: "stripe",
        reference,
        amount,
        captured: zero,
        refunded: zero,
        status:
          session.status === "expired" && session.payment_status === "unpaid"
            ? "failed"
            : "pending",
      }
    },
  }
}

async function createJsonSession(
  url: string,
  secret: string,
  body: object,
  fetcher: typeof fetch
) {
  const response = await fetcher(url, {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
    headers: {
      authorization: "Bearer " + secret,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error("HOSTED_CHECKOUT_UNCONFIRMED")
  const data: unknown = await response.json()
  if (!isRecord(data)) throw new Error("INVALID_HOSTED_CHECKOUT")
  return data
}

export async function startTabbyCheckout(
  config: Tabby,
  input: HostedInput,
  fetcher = fetch
): Promise<Session> {
  const { contact, address, shipping } = input
  if (
    !/^sk_test_\S+$/.test(config.secretKey) ||
    !contact ||
    !address || !shipping ||
    input.lines.some((line) => !line.category)
  )
    throw new Error("INVALID_TABBY_CHECKOUT")
  const data = await createJsonSession(
    tabbyBase[config.region] + "/api/v2/checkout",
    config.secretKey,
    {
      lang: input.locale,
      merchant_code: config.merchantCode,
      merchant_urls: {
        success: input.returnUrl,
        cancel: input.returnUrl,
        failure: input.returnUrl,
      },
      payment: {
        amount: decimalMoney(input.total),
        currency: input.total.currency,
        description: input.description,
        buyer: {
          name: contact.firstName + " " + contact.lastName,
          email: input.email,
          phone: contact.phone,
        },
        shipping_address: {
          city: address.city,
          address: address.street,
          zip: address.postalCode,
        },
        order: {
          reference_id: input.reference,
          shipping_amount: decimalMoney(shipping),
          tax_amount: decimalMoney(input.tax),
          items: input.lines.map((line) => ({
            reference_id: line.offerId,
            title: line.name,
            quantity: line.quantity,
            unit_price: decimalMoney(line.unitPrice),
            category: line.category,
          })),
        },
      },
    },
    fetcher
  )
  if (data.status === "rejected") return null
  const payment = data.payment
  const products =
    isRecord(data.configuration) && data.configuration.available_products
  const option =
    isRecord(products) && Array.isArray(products.installments)
      ? products.installments[0]
      : null
  if (
    data.status !== "created" ||
    !isRecord(payment) ||
    payment.is_test !== true ||
    typeof payment.id !== "string" ||
    !paymentUuid.test(payment.id) ||
    payment.currency !== input.total.currency ||
    parseMoney(payment.amount, payment.currency).minor !== input.total.minor ||
    !isRecord(option)
  )
    throw new Error("INVALID_TABBY_CHECKOUT_RESPONSE")
  return { reference: payment.id, url: checkoutUrl("tabby", option.web_url) }
}

export function tamaraAmount(money: Money) {
  const amount = Number(decimalMoney(money))
  if (
    !Number.isFinite(amount) ||
    parseMoney(String(amount), money.currency).minor !== money.minor
  )
    throw new Error("INVALID_TAMARA_AMOUNT")
  return { amount, currency: money.currency }
}

export async function startTamaraCheckout(
  apiToken: string,
  input: HostedInput,
  fetcher = fetch
): Promise<Session> {
  const { contact, address, risk, shipping } = input
  if (
    !contact?.region ||
    !contact.addressLine2 ||
    !address ||
    !risk || !shipping ||
    input.lines.some((line) => !line.sku)
  )
    throw new Error("INVALID_TAMARA_CHECKOUT")
  const { firstName, lastName, phone, region, addressLine2 } = contact
  const riskDate = (value: Date | null) =>
    value === null
      ? null
      : value.toISOString().slice(0, 10).split("-").reverse().join("-")
  const data = await createJsonSession(
    tamaraSandboxCheckout,
    apiToken,
    {
      order_reference_id: input.reference,
      description: input.description,
      total_amount: tamaraAmount(input.total),
      shipping_amount: tamaraAmount(shipping),
      tax_amount: tamaraAmount(input.tax),
      country_code: address.country,
      locale: input.locale === "ar" ? "ar_SA" : "en_US",
      platform: "web",
      consumer: {
        first_name: firstName,
        last_name: lastName,
        phone_number: phone,
        email: input.email,
      },
      merchant_url: {
        success: input.returnUrl,
        cancel: input.returnUrl,
        failure: input.returnUrl,
      },
      shipping_address: {
        first_name: firstName,
        last_name: lastName,
        phone_number: phone,
        line1: address.street,
        line2: addressLine2,
        city: address.city,
        region,
        country_code: address.country,
      },
      // This store has no premium membership tier. Payment dates come from confirmed orders.
      risk_assessment: {
        is_premium_customer: false,
        account_creation_date: riskDate(risk.registeredAt),
        total_order_count: risk.count,
        date_first_paid: riskDate(risk.first),
        date_last_paid: riskDate(risk.last),
      },
      items: input.lines.map((line) => ({
        reference_id: line.offerId,
        name: line.name,
        quantity: line.quantity,
        sku: line.sku,
        type: "Physical",
        unit_price: tamaraAmount(line.unitPrice),
        total_amount: tamaraAmount(
          moneyFromMinor(
            (BigInt(line.unitPrice.minor) * BigInt(line.quantity)).toString(),
            line.unitPrice.currency
          )
        ),
      })),
    },
    fetcher
  )
  if (
    typeof data.order_id !== "string" ||
    !paymentUuid.test(data.order_id) ||
    data.status !== "new"
  )
    throw new Error("INVALID_TAMARA_CHECKOUT_RESPONSE")
  return {
    reference: data.order_id,
    url: checkoutUrl("tamara", data.checkout_url),
  }
}
