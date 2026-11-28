"use client"

import { useActionState } from "react"
import type {
  CartActions,
  CheckoutAddress,
  CheckoutContact,
  CheckoutGateway,
  CheckoutActions,
  CheckoutQuote,
  FragmentProps,
  IdentityResult,
  ShippingAddressInput,
} from "@workspace/theme-contract/definition"

//#region buy
import { useAddToCart, type CartItem } from "@workspace/theme-contract/cart"

export function AddToBag({ item }: { item: CartItem }) {
  const cart = useAddToCart(item)
  if (!cart) return null
  return (
    <>
      <button type="button" disabled={cart.pending} onClick={cart.add}>
        {cart.pending ? cart.messages.pending : cart.messages.add}
      </button>
      {cart.status && <p role="status">{cart.messages[cart.status]}</p>}
    </>
  )
}
//#endregion

//#region cart
export function changeQuantity(
  actions: CartActions,
  offerId: string,
  revision: number,
  quantity: number
) {
  return actions.mutate({ kind: "quantity", offerId, revision, quantity })
}
//#endregion

//#region checkout
export async function startPayment(
  actions: CheckoutActions,
  reviewedMinor: string,
  revision: number,
  address: CheckoutAddress,
  provider: CheckoutGateway,
  contact?: CheckoutContact
) {
  if (!actions.begin) return null
  return actions.begin(reviewedMinor, revision, address, provider, contact)
}
//#endregion

//#region secure-payment
import { useSecurePayment } from "@workspace/theme-contract/checkout"
import type { SecurePaymentData } from "@workspace/theme-contract/definition"

export function PaymentWidget({
  payment,
  loading,
  failed,
}: {
  payment: SecurePaymentData
  loading: string
  failed: string
}) {
  const { ref, status } = useSecurePayment(payment)
  return (
    <>
      {status === "loading" && <p role="status">{loading}</p>}
      {status === "failed" && <p role="alert">{failed}</p>}
      <div ref={ref} />
    </>
  )
}
//#endregion

//#region shipping
export async function requestShipping(
  actions: CheckoutActions,
  revision: number,
  address: ShippingAddressInput
) {
  if (!actions.quote) return null
  const form = new FormData()
  form.set("city", address.city)
  form.set("street", address.street)
  form.set("postalCode", address.postalCode)
  return actions.quote(revision, form)
}

export function reviewedShipping(
  quote: Extract<CheckoutQuote, { status: "shippingOptions" }>,
  optionId: string,
  address: ShippingAddressInput
) {
  const option = quote.options.find((rate) => rate.optionId === optionId)
  if (!option) return null
  return {
    address: { quoteId: quote.id, optionId: option.optionId, address },
    reviewedMinor: option.reviewedMinor,
  }
}
//#endregion

//#region subscriptions
type PlanOffer =
  FragmentProps<"subscription-checkout">["data"]["services"][number]["plans"][number]

export function Subscribe({
  actions,
  serviceId,
  plan,
  label,
}: {
  actions: FragmentProps<"subscription-checkout">["actions"]
  serviceId: string
  plan: PlanOffer
  label: string
}) {
  const [result, submit, pending] = useActionState(
    actions.beginPlan,
    {} satisfies IdentityResult
  )
  if (plan.availability !== "available") return null
  return (
    <form action={submit}>
      <input type="hidden" name="serviceId" value={serviceId} />
      <input type="hidden" name="planId" value={plan.id} />
      <input type="hidden" name="revision" value={plan.revision} />
      <button disabled={pending}>{label}</button>
      {result.error && <p role="alert">{result.error}</p>}
    </form>
  )
}
//#endregion
