"use client"

import { Button } from "./ui/button"
import { useAddToCart, type CartItem } from "@workspace/theme-contract/cart"
import { PageLink } from "./page-link"

export function Buy({ item }: { item: CartItem }) {
  const cart = useAddToCart(item)
  if (!cart) return null
  const { messages: m, locale, status, pending, add } = cart
  return (
    <div className="folio-stack">
      <Button type="button" disabled={pending} onClick={add}>
        {pending ? m.pending : m.add}
      </Button>
      {status && (
        <p role="status">
          {m[status]}{" "}
          {status === "saved" && (
            <PageLink className="folio-link" pageId="cart" locale={locale}>
              {m.cart}
            </PageLink>
          )}
          {status === "unauthenticated" && (
            <PageLink className="folio-link" pageId="login" locale={locale}>
              {m.signIn}
            </PageLink>
          )}
        </p>
      )}
    </div>
  )
}
