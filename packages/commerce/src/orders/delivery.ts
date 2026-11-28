export type ShippingLocation = { city: string; country: string }
export type ShippingAddress = ShippingLocation & {
  street: string
  postalCode: string
}

// Identical packed parcels. Packing and volumetric weight come from fulfillment.
export type ShippingParcel = {
  actualWeightGrams: number
  volumetricWeightGrams: number
  lengthMm: number
  widthMm: number
  heightMm: number
  count: number
}
