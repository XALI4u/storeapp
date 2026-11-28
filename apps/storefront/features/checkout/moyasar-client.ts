"use client"

import type { MountSecurePayment } from "@workspace/theme-contract/checkout"
import type { MoyasarFormOptions } from "@workspace/payments/moyasar-methods"
import { checkMoyasarFailure } from "./return-actions"

const assets = "https://cdn.jsdelivr.net/npm/moyasar-payment-form@2.3.0/dist/"
const applePayVersion = 6

function applePayOrigin() {
  const apple = (
    window as Window & {
      ApplePaySession?: {
        canMakePayments(): boolean
        supportsVersion(version: number): boolean
      }
    }
  ).ApplePaySession
  if (!window.isSecureContext || !apple) return null
  try {
    return apple.supportsVersion(applePayVersion) && apple.canMakePayments()
      ? window.location.origin
      : null
  } catch {
    return null
  }
}

function methodsOnDevice(options: MoyasarFormOptions, origin: string | null) {
  return options.methods.filter(
    (method) => method !== "applepay" || options.applePay?.origin === origin
  )
}

const scriptIntegrity =
  "sha384-1EtqiHfTdzVtlk1ChJ9HeyrZU7ScCc9S+vN8eiUDIeJmcv7kx5TJG0dWoxQOcVJB"
const stylesheetIntegrity =
  "sha384-kXA6TcBKVzqpjpsbaJciletoxOQ3kNhUKCCMPpZaXA2MOhJMTaqVspZdFxXo5iTA"
let resources: Promise<unknown> | undefined

function loadAsset<T extends HTMLLinkElement | HTMLScriptElement>(
  element: T,
  integrity: string
) {
  element.crossOrigin = "anonymous"
  element.integrity = integrity
  return new Promise<void>((resolve, reject) => {
    element.addEventListener("load", () => resolve(), { once: true })
    element.addEventListener(
      "error",
      () => {
        element.remove()
        reject(new Error("PAYMENT_ASSET_UNAVAILABLE"))
      },
      { once: true }
    )
    document.head.append(element)
  })
}

function loadResources() {
  if (resources) return resources
  const stylesheet = document.createElement("link")
  stylesheet.rel = "stylesheet"
  stylesheet.href = assets + "moyasar.css"
  const script = document.createElement("script")
  script.src = assets + "moyasar.umd.min.js"
  resources = Promise.all([
    loadAsset(stylesheet, stylesheetIntegrity),
    loadAsset(script, scriptIntegrity),
  ]).catch((error) => {
    stylesheet.remove()
    script.remove()
    resources = undefined
    throw error
  })
  return resources
}

export const mountSecurePayment: MountSecurePayment = async (
  element,
  payment,
  signal
) => {
  await loadResources()
  if (signal.aborted) return
  const sdk = (
    window as Window & { Moyasar?: { init: (config: object) => void } }
  ).Moyasar
  const methods = methodsOnDevice(payment.options, applePayOrigin())
  if (!sdk || !methods.length) throw new Error("PAYMENT_METHOD_UNAVAILABLE")
  const apple = methods.includes("applepay") ? payment.options.applePay : null
  element.setAttribute("data-moyasar-form", "")
  signal.addEventListener("abort", () => element.replaceChildren(), {
    once: true,
  })
  sdk.init({
    element,
    amount: payment.amount,
    currency: payment.currency,
    description: payment.description,
    callback_url: payment.callbackUrl,
    publishable_api_key: payment.publishableKey,
    given_id: payment.reference,
    use_payment_intent: true,
    payment_intent: {
      id: payment.intent.id,
      client_secret: payment.intent.clientSecret,
    },
    methods,
    ...(apple && {
      apple_pay: {
        version: applePayVersion,
        country: apple.country,
        label: apple.label,
        validate_merchant_url: apple.validateMerchantUrl,
      },
    }),
    apply_coupon: false,
    fixed_width: true,
    on_failure: async () => {
      if (
        !signal.aborted &&
        (await checkMoyasarFailure(payment.reference).catch(() => false)) &&
        !signal.aborted
      )
        window.location.assign(payment.returnPath)
    },
  })
}
