"use client"

import { useState, useTransition } from "react"
import type {
  CartPresentation,
  CartActions,
  CartMutation,
  CartResult,
} from "@workspace/theme-contract/definition"
import { PageLink } from "@workspace/theme-contract/navigation"
import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"

export function CartEditor({
  initial,
  actions,
  locale,
  messages: m,
  reviewOnly,
}: {
  initial: CartPresentation
  actions: CartActions
  locale: string
  messages: Readonly<Record<string, string>>
  reviewOnly: boolean
}) {
  const [cart, setCart] = useState(initial)
  const [pending, start] = useTransition()
  const [status, setStatus] = useState<CartResult["status"] | null>(null)
  const [after, setAfter] = useState<string | null>(null)
  const [marketsAfter, setMarketsAfter] = useState<string | null>(null)
  const [marketId, setMarketId] = useState(
    initial.status === "authenticated" ? (initial.market?.id ?? "") : ""
  )
  const [currency, setCurrency] = useState(
    initial.status === "authenticated" ? (initial.currency ?? "") : ""
  )
  const refresh = (
    cursor: string | null = after,
    marketCursor: string | null = marketsAfter
  ) =>
    start(async () => {
      try {
        setCart(await actions.read(cursor, marketCursor))
        setAfter(cursor)
        setMarketsAfter(marketCursor)
        setStatus(null)
      } catch {
        setStatus("failed")
      }
    })
  const mutate = (input: CartMutation) =>
    start(async () => {
      try {
        const result = await actions.mutate(input)
        setStatus(result.status)
        if (result.status === "saved" || result.status === "conflict") {
          setCart(await actions.read(null, marketsAfter))
          setAfter(null)
        }
      } catch {
        setStatus("failed")
      }
    })
  if (cart.status === "guest")
    return (
      <div className="grid gap-4">
        <p>{m.guest}</p>
        <PageLink pageId="login" locale={locale} className="underline">
          {m.signIn}
        </PageLink>
      </div>
    )
  const markets = [
    ...(cart.market &&
    !cart.markets.items.some((value) => value.id === cart.market!.id)
      ? [cart.market]
      : []),
    ...cart.markets.items,
  ]
  const selected = markets.find((value) => value.id === marketId)
  return (
    <div className="grid gap-6" aria-busy={pending}>
      <fieldset disabled={pending} className="grid gap-3">
        {!reviewOnly && (
          <form
            className="grid gap-3 sm:grid-cols-3"
            onSubmit={(event) => {
              event.preventDefault()
              mutate({
                kind: "market",
                marketId,
                currency,
                revision: cart.revision,
              })
            }}
          >
            <label className="grid gap-2">
              {m.market}
              <select
                className="h-9 rounded-md border bg-background px-2"
                value={marketId}
                onChange={(event) => {
                  const value = markets.find(
                    (item) => item.id === event.target.value
                  )
                  setMarketId(event.target.value)
                  setCurrency(value?.currency ?? "")
                }}
                required
              >
                <option value="">{m.selectMarket}</option>
                {markets.map((value) => (
                  <option key={value.id} value={value.id}>
                    {value.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-2">
              {m.currency}
              <select
                className="h-9 rounded-md border bg-background px-2"
                value={currency}
                onChange={(event) => setCurrency(event.target.value)}
                required
              >
                <option value="">{m.currency}</option>
                {selected?.displayCurrencies.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" disabled={!selected || !currency}>
              {m.save}
            </Button>
          </form>
        )}
        {!reviewOnly && marketsAfter && (
          <Button variant="outline" onClick={() => refresh(after, null)}>
            {m.market}
          </Button>
        )}
        {!reviewOnly && cart.markets.next && (
          <Button
            variant="outline"
            onClick={() => refresh(after, cart.markets.next)}
          >
            {m.moreMarkets}
          </Button>
        )}
        {cart.market && (
          <p>
            {cart.market.name} · {cart.currency} · {m[cart.market.taxPolicy]}
          </p>
        )}
        {!cart.lines.length && <p>{m.empty}</p>}
        <ul className="grid gap-4">
          {cart.lines.map((line) => (
            <li key={line.offerId} className="grid gap-3 rounded-lg border p-4">
              <h2 className="font-semibold">
                {line.productName ?? m.unavailable}
              </h2>
              <p>{line.name}</p>
              {line.choices.map((choice) => (
                <p key={choice.groupId}>
                  {choice.group}: {choice.value}
                </p>
              ))}
              {line.available ? (
                <p>
                  {line.unit} × {line.quantity} = {line.line}
                </p>
              ) : (
                <p role="status">{m.unavailable}</p>
              )}
              {reviewOnly ? (
                <p>
                  {m.quantity}: {line.quantity}
                </p>
              ) : (
                <form
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={(event) => {
                    event.preventDefault()
                    const form = new FormData(event.currentTarget)
                    mutate({
                      kind: "quantity",
                      offerId: line.offerId,
                      revision: cart.revision,
                      quantity: Number(form.get("quantity")),
                    })
                  }}
                >
                  <label className="grid w-28 gap-2">
                    {m.quantity}
                    <Input
                      key={`${line.offerId}:${cart.revision}`}
                      name="quantity"
                      type="number"
                      min="1"
                      step="1"
                      defaultValue={line.quantity}
                      required
                    />
                  </label>
                  <Button type="submit">{m.save}</Button>
                  <Button
                    type="button"
                    variant="outline"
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
              )}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-3">
          {after && (
            <Button variant="outline" onClick={() => refresh(null)}>
              {m.cart}
            </Button>
          )}
          {cart.next && (
            <Button variant="outline" onClick={() => refresh(cart.next)}>
              {m.next}
            </Button>
          )}
          <Button variant="outline" onClick={() => refresh()}>
            {m.refresh}
          </Button>
        </div>
      </fieldset>
      {status && <p role="status">{m[status]}</p>}
      {cart.review.subtotal && (
        <p className="font-semibold">
          {m.subtotal}: {cart.review.subtotal}
        </p>
      )}
      {cart.review.unavailableCount > 0 && (
        <p role="status">
          {m.unavailableLines}: {cart.review.unavailableCount}
        </p>
      )}
      <p className="text-sm text-muted-foreground">{m.reviewNotice}</p>
      <PageLink
        pageId={reviewOnly ? "cart" : "checkout"}
        locale={locale}
        className="w-fit underline"
      >
        {reviewOnly ? m.cart : m.checkout}
      </PageLink>
    </div>
  )
}
