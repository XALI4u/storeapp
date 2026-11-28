export type DownloadView = Readonly<{
  title: string
  fileName: string
  href: string
}>

export type DownloadListView = Readonly<{
  items: readonly DownloadView[]
  title: string
  download: string
  next?: Readonly<{ href: string; label: string }>
}>

export type OfferPresentation = Readonly<{
  id: string
  variantId: string | null
  name: string
}> &
  (
    | Readonly<{ mode: "digital" }>
    | Readonly<{ mode: "ready" | "made-to-order" }>
  )
export type DigitalOffer = Extract<OfferPresentation, { mode: "digital" }>

export function isDigitalOffer(
  offer: OfferPresentation
): offer is DigitalOffer {
  return offer.mode === "digital"
}
