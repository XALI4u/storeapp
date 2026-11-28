"use client"

import { Button } from "../ui/button"
import { useAddToCart, type CartItem } from "@workspace/theme-contract/cart"
import { PageLink } from "../page-link"

export function BagButton({ item }: { item: CartItem }) {
  const cart = useAddToCart(item)
  if (!cart) return null
  const m = cart.messages
  return (
    <div className="fihris-fields">
      <Button
        type="button"

        disabled={cart.pending}
        onClick={cart.add}
      >
        {cart.pending ? m.pending : m.add}
      </Button>
      {cart.status && (
        <p role="status">
          {m[cart.status]}{" "}
          {cart.status === "saved" && (
            <PageLink
              className="fihris-text-link"
              pageId="cart"
              locale={cart.locale}
            >
              {m.cart}
            </PageLink>
          )}
          {cart.status === "unauthenticated" && (
            <PageLink
              className="fihris-text-link"
              pageId="login"
              locale={cart.locale}
            >
              {m.signIn}
            </PageLink>
          )}
        </p>
      )}
    </div>
  )
}
