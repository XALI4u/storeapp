"use client"

import { buttonStyles } from "../ui/button"
import { useState, useTransition } from "react"
import type {
  CartPresentation,
  FragmentProps,
} from "@workspace/theme-contract/definition"
import { PageLink } from "../page-link"
import type { definition } from "../manifest"

type Props = FragmentProps<"customer-cart", typeof definition>
export type MemberCart = Extract<CartPresentation, { status: "authenticated" }>

export function Bag({ data, actions, messages: m, locale }: Props) {
  const [page, setPage] = useState<{
    initial: CartPresentation
    value: CartPresentation
    cursor: string | null
  } | null>(null)
  const current = page?.initial === data ? page : null
  const cart = current?.value ?? data
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  if (cart.status === "guest")
    return (
      <PageLink pageId="login" locale={locale} className={buttonStyles()}>
        {m["sign-in-gate"]}
      </PageLink>
    )
  if (!cart.review.lineCount) return <p>{m["bag-empty"]}</p>

  function read(cursor: string | null) {
    start(async () => {
      setError(null)
      try {
        setPage({
          initial: data,
          value: await actions.read(cursor, null),
          cursor,
        })
      } catch {
        setError("failed")
      }
    })
  }

  return (
    <div className="fihris-order-grid" aria-busy={pending}>
      <div className="fihris-fields">
        <ul className="fihris-bag-lines">
          {cart.lines.map((line) => (
            <li key={line.offerId}>
              <div>
                <p>{line.productName ?? line.name}</p>
                {line.choices.map((choice) => (
                  <small key={choice.groupId}>
                    {choice.group}: {choice.value}{" "}
                  </small>
                ))}
                <p>{line.available ? line.line : m["line-unavailable"]}</p>
              </div>
              <form
                className="fihris-actions"
                key={cart.revision}
                onSubmit={(event) => {
                  event.preventDefault()
                  const form = new FormData(event.currentTarget)
                  const remove =
                    (event.nativeEvent as SubmitEvent).submitter?.getAttribute(
                      "value"
                    ) === "remove"
                  start(async () => {
                    try {
                      const result = await actions.mutate(
                        remove
                          ? {
                              kind: "remove",
                              offerId: line.offerId,
                              revision: cart.revision,
                            }
                          : {
                              kind: "quantity",
                              offerId: line.offerId,
                              revision: cart.revision,
                              quantity: Number(form.get("quantity")),
                            }
                      )
                      setError(result.status === "saved" ? null : result.status)
                      if (
                        result.status === "saved" ||
                        result.status === "conflict"
                      )
                        setPage(null)
                    } catch {
                      setError("failed")
                    }
                  })
                }}
              >
                <label>
                  {m.quantity}
                  <input
                    name="quantity"
                    type="number"
                    min="1"
                    step="1"
                    defaultValue={line.quantity}
                    disabled={pending}
                    required
                  />
                </label>
                <button type="submit" disabled={pending}>
                  {m.apply}
                </button>
                <button
                  type="submit"
                  value="remove"
                  formNoValidate
                  disabled={pending}
                >
                  {m.remove}
                </button>
              </form>
            </li>
          ))}
        </ul>
        {error && <p role="alert">{m[error] ?? m.failure}</p>}
        <div className="fihris-actions">
          {current?.cursor && (
            <button type="button" disabled={pending} onClick={() => read(null)}>
              {m["first-page"]}
            </button>
          )}
          {cart.next && (
            <button
              type="button"
              disabled={pending}
              onClick={() => read(cart.next)}
            >
              {m.more}
            </button>
          )}
        </div>
      </div>
      <aside className="fihris-summary">
        <h2>{m.review}</h2>
        {cart.review.subtotal && (
          <p>
            {m.subtotal} <bdi>{cart.review.subtotal}</bdi>
          </p>
        )}
        {cart.review.approximate && (
          <p>
            {m["approximate-price"]} <bdi>{cart.review.approximate}</bdi>
          </p>
        )}
        {cart.review.unavailableCount ? (
          <p>{m["line-unavailable"]}</p>
        ) : (
          <PageLink
            pageId="checkout"
            locale={locale}
            className={buttonStyles()}
          >
            {m.checkout}
          </PageLink>
        )}
      </aside>
    </div>
  )
}
