"use client"

import { Button, buttonStyles } from "./ui/button"
import { Field, Input } from "./ui/field"
import { useState, useTransition } from "react"
import { panel, splitPanels } from "./presentation"
import { PageLink } from "./page-link"
import type {
  CartMutation,
  CartPresentation,
  FragmentProps,
} from "@workspace/theme-contract/definition"
import type { definition } from "./manifest"

type Props = FragmentProps<"customer-cart", typeof definition>

export function Cart({ data, actions, messages: m, locale }: Props) {
  const [page, setPage] = useState<{
    source: CartPresentation
    cart: CartPresentation
    cursor: string | null
  } | null>(null)
  const [pending, start] = useTransition()
  const [failed, setFailed] = useState<string | null>(null)
  const current = page?.source === data ? page : null
  const cart = current?.cart ?? data
  if (cart.status === "guest" || !cart.review.lineCount) {
    const signIn = cart.status === "guest"
    return (
      <div className={`${panel} grid max-w-xl gap-4`}>
        <p role="status" className="text-muted-foreground">
          {m[signIn ? "sign-in-to-cart" : "empty-cart"]}
        </p>
        <PageLink
          pageId={signIn ? "login" : "home"}
          locale={locale}
          className={buttonStyles({ className: "w-fit" })}
        >
          {m[signIn ? "login" : "browse-store"]}
        </PageLink>
      </div>
    )
  }

  function read(cursor: string | null) {
    start(async () => {
      setFailed(null)
      try {
        setPage({
          source: data,
          cart: await actions.read(cursor, null),
          cursor,
        })
      } catch {
        setFailed("failed")
      }
    })
  }

  function mutate(input: CartMutation) {
    start(async () => {
      try {
        const { status } = await actions.mutate(input)
        setFailed(status === "saved" ? null : status)
        if (status === "saved" || status === "conflict") setPage(null)
      } catch {
        setFailed("failed")
      }
    })
  }

  return (
    <div className={splitPanels} aria-busy={pending}>
      <section className={`${panel} grid gap-2`}>
        <h2 className="border-b border-border pb-4 text-lg font-semibold">
          {m["cart-items"]}
        </h2>
        <ul className="divide-y divide-border">
          {cart.lines.map((line) => (
            <li key={line.offerId} className="grid min-w-0 gap-3 py-4">
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <div className="grid min-w-0 gap-1">
                  <h3 className="font-semibold wrap-anywhere">
                    {line.productName ?? line.name}
                  </h3>
                  {!!line.choices.length && (
                    <ul className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                      {line.choices.map((choice) => (
                        <li
                          key={choice.groupId}
                          className="rounded-md bg-muted px-2 py-1 wrap-anywhere"
                        >
                          {choice.group} · {choice.value}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <p
                  className={
                    line.available
                      ? "font-semibold tabular-nums"
                      : "text-sm text-destructive"
                  }
                >
                  <bdi>
                    {line.available ? line.line : m["offer-unavailable"]}
                  </bdi>
                </p>
              </div>
              <form
                className="flex flex-wrap items-end gap-2"
                key={cart.revision}
                onSubmit={(event) => {
                  event.preventDefault()
                  mutate({
                    kind: "quantity",
                    offerId: line.offerId,
                    revision: cart.revision,
                    quantity: Number(
                      new FormData(event.currentTarget).get("quantity")
                    ),
                  })
                }}
              >
                <Field>
                  {m.quantity}
                  <Input
                    name="quantity"
                    className="w-20"
                    type="number"
                    min={1}
                    required
                    defaultValue={line.quantity}
                    disabled={pending}
                  />
                </Field>
                <Button variant="outline" type="submit" disabled={pending}>
                  {m.apply}
                </Button>
                <Button
                  variant="ghost"
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    mutate({
                      kind: "remove",
                      offerId: line.offerId,
                      revision: cart.revision,
                    })
                  }
                >
                  {m.remove}
                </Button>
              </form>
            </li>
          ))}
        </ul>
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            {m[failed] ?? m.failed}
          </p>
        )}
        {(current?.cursor || cart.next) && (
          <div className="flex flex-wrap gap-3">
            {current?.cursor && (
              <Button
                variant="outline"
                type="button"
                onClick={() => read(null)}
                disabled={pending}
              >
                {m.previous}
              </Button>
            )}
            {cart.next && (
              <Button
                type="button"
                onClick={() => read(cart.next)}
                disabled={pending}
              >
                {m.next}
              </Button>
            )}
          </div>
        )}
      </section>
      <aside className={`${panel} grid gap-4`}>
        <h2 className="text-lg font-semibold">{m["order-summary"]}</h2>
        <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-4">
          <span className="text-muted-foreground">{m.subtotal}</span>
          <bdi className="font-semibold tabular-nums">
            {cart.review.subtotal}
          </bdi>
        </div>
        {cart.review.approximate && (
          <p className="text-sm text-muted-foreground">
            <bdi>{cart.review.approximate}</bdi>
          </p>
        )}
        {cart.review.unavailableCount > 0 ? (
          <p>{m["offer-unavailable"]}</p>
        ) : pending ? (
          <Button className="w-full" type="button" disabled>
            {m.pending}
          </Button>
        ) : (
          <PageLink
            pageId="checkout"
            locale={locale}
            className={buttonStyles({ className: "w-full" })}
          >
            {m["continue-to-payment"]}
          </PageLink>
        )}
      </aside>
    </div>
  )
}
