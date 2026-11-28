"use client"

import { Button, buttonStyles } from "./ui/button"
import { useState, useTransition } from "react"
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
  if (cart.status === "guest")
    return (
      <PageLink pageId="login" locale={locale} className={buttonStyles()}>
        {m.login}
      </PageLink>
    )
  if (!cart.review.lineCount) return <p role="status">{m["empty-cart"]}</p>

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
    <div className="folio-ledger" aria-busy={pending}>
      <ul className="folio-ledger-lines">
        {cart.lines.map((line) => (
          <li key={line.offerId}>
            <div>
              <p>{line.productName ?? line.name}</p>
              {line.choices.map((choice) => (
                <small key={choice.groupId}>
                  {choice.group} · {choice.value}{" "}
                </small>
              ))}
              <p>{line.available ? line.line : m["offer-unavailable"]}</p>
            </div>
            <form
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
              <label>
                {m.quantity}
                <input
                  name="quantity"
                  type="number"
                  min={1}
                  required
                  defaultValue={line.quantity}
                  disabled={pending}
                />
              </label>
              <button type="submit" disabled={pending}>
                {m.apply}
              </button>
              <button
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
              </button>
            </form>
          </li>
        ))}
      </ul>
      {failed && <p role="alert">{m[failed] ?? m.failed}</p>}
      <div className="folio-tags">
        {current?.cursor && (
          <button type="button" onClick={() => read(null)} disabled={pending}>
            {m.previous}
          </button>
        )}
        {cart.next && (
          <button
            type="button"
            onClick={() => read(cart.next)}
            disabled={pending}
          >
            {m.next}
          </button>
        )}
      </div>
      <footer className="folio-totals">
        <p>
          {m.subtotal} <bdi>{cart.review.subtotal}</bdi>
        </p>
        {cart.review.approximate && (
          <p>
            <bdi>{cart.review.approximate}</bdi>
          </p>
        )}
        {cart.review.unavailableCount > 0 ? (
          <p>{m["offer-unavailable"]}</p>
        ) : pending ? (
          <Button type="button" disabled>
            {m.pending}
          </Button>
        ) : (
          <PageLink
            pageId="checkout"
            locale={locale}
            className={buttonStyles()}
          >
            {m["continue-to-payment"]}
          </PageLink>
        )}
      </footer>
    </div>
  )
}
