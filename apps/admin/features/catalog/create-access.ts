import { CAPABILITIES as C } from "@workspace/auth/access"

export const createProductCapabilities = [
  C.catalogRead,
  C.catalogWrite,
  C.offersWrite,
  C.pricingRead,
  C.pricingWrite,
] as const
