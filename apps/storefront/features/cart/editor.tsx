"use client"

import { useState, useTransition } from "react"
import type {
  CartPresentation,
  CartActions,
  CartMutation,
  CartResult,
} from "@workspace/theme-contract/definition"
import { PageLink } from "@workspace/theme-contract/navigation"
import { Button, buttonVariants } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { Card, CardContent, CardFooter } from "@workspace/ui/components/card"
import { Empty, EmptyHeader, EmptyTitle } from "@workspace/ui/components/empty"

export function CartEditor({
  initial,
  actions,
  locale,
  messages: m,
  reviewOnly,
  simulate,
}: {
  initial: CartPresentation
  actions: CartActions
  locale: string
  messages: Readonly<Record<string, string>>
  reviewOnly: boolean
  simulate?: (
    revision: number,
    address: string
  ) => Promise<
    { status: CartResult["status"] } | { status: "created"; id: string }
  >
}) {
  const [cart, setCart] = useState(initial)
  const [pending, start] = useTransition()
  const [status, setStatus] = useState<CartResult["status"] | null>(null)
  const [orderId, setOrderId] = useState<string | null>(null)
  const [after, setAfter] = useState<string | null>(null)

  async function load(cursor: string | null) {
    setCart(await actions.read(cursor, null))
    setAfter(cursor)
  }
  const readPage = (cursor: string | null) =>
    start(async () => {
      try {
        await load(cursor)
        setStatus(null)
      } catch {
        setStatus("failed")
      }
    })
  const mutate = (input: CartMutation) =>
    start(async () => {
      try {
        const result = await actions.mutate(input)
        if (result.status === "saved" || result.status === "conflict")
          await load(null)
        setStatus(result.status === "saved" ? null : result.status)
      } catch {
        setStatus("failed")
      }
    })

  if (orderId)
    return (
      <Alert role="status">
        <AlertDescription>
          {m.orderPlaced} <bdi>{orderId}</bdi>
        </AlertDescription>
      </Alert>
    )

  if (cart.status === "guest")
    return (
      <div className="grid justify-items-start gap-4">
        <p>{m.guest}</p>
        <PageLink pageId="login" locale={locale} className={buttonVariants()}>
          {m.signIn}
        </PageLink>
      </div>
    )

  const canReview =
    cart.review.lineCount > 0 && cart.review.unavailableCount === 0
  return (
    <div className="grid gap-5" aria-busy={pending}>
      {status && (
        <Alert variant="destructive">
          <AlertDescription>{m[status]}</AlertDescription>
          {status === "failed" && (
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => readPage(after)}
            >
              {m.retry}
            </Button>
          )}
        </Alert>
      )}
      {cart.review.lineCount === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{m.empty}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(15rem,20rem)]">
          <div className="grid min-w-0 gap-3">
            <ul className="divide-y rounded-lg border">
              {cart.lines.map((line) => {
                const title = line.productName ?? line.name ?? m.unavailable
                const setQuantity = (quantity: number) =>
                  mutate({
                    kind: "quantity",
                    offerId: line.offerId,
                    revision: cart.revision,
                    quantity,
                  })
                return (
                  <li
                    key={line.offerId}
                    className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto]"
                  >
                    <div className="grid min-w-0 content-start gap-1 break-words">
                      <h2 className="font-medium">{title}</h2>
                      {line.name && line.name !== title && (
                        <p className="text-sm text-muted-foreground">
                          {line.name}
                        </p>
                      )}
                      {line.choices.length > 0 && (
                        <ul className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                          {line.choices.map((choice) => (
                            <li key={choice.groupId}>
                              {choice.group}: {choice.value}
                            </li>
                          ))}
                        </ul>
                      )}
                      {line.unit && line.quantity > 1 && (
                        <p className="text-sm text-muted-foreground">
                          {line.unit}
                        </p>
                      )}
                      {!line.available && (
                        <p className="text-sm text-muted-foreground">
                          {m.unavailable}
                        </p>
                      )}
                    </div>
                    <div className="grid content-start justify-items-start gap-2 sm:justify-items-end">
                      {line.available && (
                        <p className="font-semibold">{line.line}</p>
                      )}
                      {!reviewOnly && line.approximate && (
                        <p className="text-sm text-muted-foreground">
                          {m.approximate} <bdi>{line.approximate}</bdi>
                        </p>
                      )}
                      {reviewOnly ? (
                        <p className="text-sm">
                          {m.quantity}: {line.quantity}
                        </p>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <div
                            role="group"
                            aria-label={m.quantity}
                            className="flex items-center gap-2"
                          >
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              aria-label={m.decrease}
                              disabled={pending || line.quantity <= 1}
                              onClick={() => setQuantity(line.quantity - 1)}
                            >
                              −
                            </Button>
                            <output aria-label={m.quantity}>
                              {line.quantity}
                            </output>
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              aria-label={m.increase}
                              disabled={
                                pending ||
                                !line.available ||
                                line.quantity >= Number.MAX_SAFE_INTEGER
                              }
                              onClick={() => setQuantity(line.quantity + 1)}
                            >
                              +
                            </Button>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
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
                        </div>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
            {(after || cart.next) && (
              <div className="flex flex-wrap gap-2">
                {after && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => readPage(null)}
                  >
                    {m.firstPage}
                  </Button>
                )}
                {cart.next && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => readPage(cart.next)}
                  >
                    {m.next}
                  </Button>
                )}
              </div>
            )}
          </div>
          <Card>
            <CardContent>
              {cart.review.subtotal ? (
                <div className="flex flex-wrap justify-between gap-2 font-semibold">
                  <span>{m.subtotal}</span>
                  <span>{cart.review.subtotal}</span>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {m.unavailableLines}
                </p>
              )}
              {!reviewOnly && cart.review.approximate && (
                <p className="text-sm text-muted-foreground">
                  {m.approximate} <bdi>{cart.review.approximate}</bdi>
                </p>
              )}
              {reviewOnly && (
                <p className="mt-2 text-sm text-muted-foreground">
                  {simulate ? m.simulationNotice : m.reviewNotice}
                </p>
              )}
            </CardContent>
            <CardFooter>
              {reviewOnly && simulate && canReview ? (
                <form
                  className="grid w-full gap-3"
                  onSubmit={(event) => {
                    event.preventDefault()
                    const address = new FormData(event.currentTarget).get(
                      "address"
                    )
                    if (typeof address !== "string") return
                    start(async () => {
                      try {
                        const result = await simulate(cart.revision, address)
                        if (result.status === "created") setOrderId(result.id)
                        else {
                          if (result.status === "conflict") await load(null)
                          setStatus(result.status)
                        }
                      } catch {
                        setStatus("failed")
                      }
                    })
                  }}
                >
                  <label className="grid gap-2">
                    {m.deliveryAddress}
                    <Input name="address" required disabled={pending} />
                  </label>
                  <Button type="submit" disabled={pending}>
                    {m.placeSimulation}
                  </Button>
                </form>
              ) : reviewOnly ? (
                <PageLink
                  pageId="cart"
                  locale={locale}
                  className={buttonVariants({ variant: "outline" })}
                >
                  {m.cart}
                </PageLink>
              ) : canReview && !pending ? (
                <PageLink
                  pageId="checkout"
                  locale={locale}
                  className={buttonVariants()}
                >
                  {m.checkout}
                </PageLink>
              ) : (
                <Button type="button" disabled>
                  {m.checkout}
                </Button>
              )}
            </CardFooter>
          </Card>
        </div>
      )}
      {reviewOnly && cart.review.lineCount === 0 && (
        <PageLink
          pageId="cart"
          locale={locale}
          className={buttonVariants({ variant: "outline" })}
        >
          {m.cart}
        </PageLink>
      )}
    </div>
  )
}
