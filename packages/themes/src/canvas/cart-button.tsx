"use client"

import { Button } from "./ui/button"
import { useAddToCart, type CartItem } from "@workspace/theme-contract/cart"
import { PageLink } from "./page-link"

export function CartButton({
  className,
  ...item
}: CartItem & { className?: string }) {
  const cart = useAddToCart(item)
  if (!cart) return null
  const { add, pending, status, locale, messages } = cart
  return (
    <div className="grid gap-2">
      <Button
        type="button"
        className={className}
        disabled={pending}
        onClick={add}
      >
        {pending ? messages.pending : messages.add}
      </Button>
      {status && (
        <p role="status">
          {messages[status]}{" "}
          {status === "unauthenticated" ? (
            <PageLink pageId="login" locale={locale} className="underline">
              {messages.signIn}
            </PageLink>
          ) : (
            <PageLink pageId="cart" locale={locale} className="underline">
              {messages.cart}
            </PageLink>
          )}
        </p>
      )}
    </div>
  )
}
