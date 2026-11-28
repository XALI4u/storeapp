import type { PaymentSettings } from "./gateways.ts"

const walletCurrency = "SAR"
const appleMerchantValidation = "https://api.moyasar.com/v1/applepay/initiate"

export type MoyasarFormMethod = "creditcard" | "stcpay" | "applepay"
export type ApplePayConfiguration = {
  origin: string
  country: string
  label: string
}

export function moyasarCheckoutMethods(
  settings: PaymentSettings | null,
  currency: string,
  account: { stcPay: boolean; applePay: ApplePayConfiguration | null }
) {
  // Existing local checkouts retain their card setup until the first save.
  const selected =
    settings === null
      ? ["cards"]
      : settings.primary?.gateway === "moyasar"
        ? settings.primary.methods
        : []
  const methods: MoyasarFormMethod[] = []
  if (selected.includes("cards")) methods.push("creditcard")
  if (
    currency === walletCurrency &&
    selected.includes("stcPay") &&
    account.stcPay
  )
    methods.push("stcpay")
  const applePay =
    currency === walletCurrency && selected.includes("applePay")
      ? account.applePay
      : null
  if (applePay) methods.push("applepay")
  return {
    methods,
    applePay: applePay && {
      ...applePay,
      validateMerchantUrl: appleMerchantValidation,
    },
  }
}

export type MoyasarFormOptions = ReturnType<typeof moyasarCheckoutMethods>
