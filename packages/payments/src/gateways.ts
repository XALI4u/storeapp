const buyerContact = ["firstName", "lastName", "phone"] as const

export const paymentGateways = {
  moyasar: {
    checkout: { form: "embedded", buyer: null },
    role: "primary",
    methods: [
      "cards",
      "applePay",
      "stcPay",
      "samsungPay",
      "googlePay",
      "sadad",
    ],
    documentation: "https://docs.moyasar.com/",
  },
  stripe: {
    checkout: { form: "hosted", buyer: null },
    role: "primary",
    methods: [
      "cards",
      "wallets",
      "bankDebits",
      "bankRedirects",
      "bankTransfers",
      "installments",
      "realTime",
      "stablecoins",
      "vouchers",
      "giftCards",
    ],
    documentation: "https://docs.stripe.com/payments/payment-methods/overview",
  },
  tabby: {
    checkout: {
      form: "hosted",
      buyer: { fields: buyerContact, lineField: "category", history: false },
    },
    role: "addon",
    methods: ["installments", "payNextMonth"],
    documentation: "https://docs.tabby.ai/introduction/what-is-tabby",
  },
  tamara: {
    checkout: {
      form: "hosted",
      buyer: {
        fields: [...buyerContact, "region", "addressLine2"],
        lineField: "sku",
        history: true,
      },
    },
    role: "addon",
    methods: ["installments", "payInFull"],
    documentation: "https://docs.tamara.co/docs/introduction-to-tamara",
  },
} as const

export type GatewayId = keyof typeof paymentGateways
type MatchingGateway<Shape> = {
  [Id in GatewayId]: (typeof paymentGateways)[Id] extends Shape ? Id : never
}[GatewayId]

export type HostedProvider = MatchingGateway<{ checkout: { form: "hosted" } }>
export type PrimaryGateway = MatchingGateway<{ role: "primary" }>
export type AddonGateway = MatchingGateway<{ role: "addon" }>

export function isGateway(value: unknown): value is GatewayId {
  return typeof value === "string" && Object.hasOwn(paymentGateways, value)
}

export type PaymentMethod =
  (typeof paymentGateways)[GatewayId]["methods"][number]
export const gatewayIds = Object.keys(paymentGateways) as GatewayId[]
export const primaryGateways = gatewayIds.filter(
  (id): id is PrimaryGateway => paymentGateways[id].role === "primary"
)
export const addonGateways = gatewayIds.filter(
  (id): id is AddonGateway => paymentGateways[id].role === "addon"
)

export type PaymentSettings = {
  primary: { gateway: PrimaryGateway; methods: PaymentMethod[] } | null
  addons: AddonGateway[]
}
export type PaymentSettingsRecord = {
  revision: number
  settings: PaymentSettings | null
}

export function isPrimaryGateway(value: unknown): value is PrimaryGateway {
  return isGateway(value) && paymentGateways[value].role === "primary"
}

export function isAddonGateway(value: unknown): value is AddonGateway {
  return isGateway(value) && paymentGateways[value].role === "addon"
}
