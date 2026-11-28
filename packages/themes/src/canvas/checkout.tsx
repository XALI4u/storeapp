"use client"

import { Button, buttonStyles } from "./ui/button"
import { Field, Input, Select, Textarea } from "./ui/field"
import { useState, useTransition } from "react"
import type {
  CheckoutQuote,
  CheckoutReview,
  CheckoutGateway,
  FragmentProps,
  SecurePaymentData,
  ShippingAddressInput,
} from "@workspace/theme-contract/definition"
import { useSecurePayment } from "@workspace/theme-contract/checkout"
import { panel, splitPanels } from "./presentation"
import { PageLink } from "./page-link"
import type { definition } from "./manifest"

type Props = FragmentProps<"customer-checkout", typeof definition>
type Quote = Extract<CheckoutQuote, { status: "shippingOptions" }>
const shippingFields = {
  city: "city",
  street: "street",
  postalCode: "postal-code",
} as const
const contactFields = {
  firstName: "first-name",
  lastName: "last-name",
  phone: "phone",
  region: "region",
  addressLine2: "address-line2",
} as const

export function Checkout({ data: order, actions, messages: m, locale }: Props) {
  if (order.receipt) {
    const receipt = order.receipt
    return (
      <article className={`${panel} grid max-w-2xl gap-4`}>
        <h2 role="status">{m[receipt.status]}</h2>
        <p>
          <bdi className="wrap-anywhere">{receipt.reference}</bdi>
        </p>
        <p>
          {m.total} <bdi>{receipt.total}</bdi>
        </p>
        {receipt.downloads && (
          <ul className="divide-y [&_a]:flex [&_a]:justify-between [&_a]:gap-3 [&_a]:py-3">
            {receipt.downloads.items.map((item) => (
              <li key={item.href}>
                <a href={item.href}>{item.title}</a>
              </li>
            ))}
          </ul>
        )}
        <PageLink
          className="underline underline-offset-4"
          pageId="cart"
          locale={locale}
        >
          {m.cart}
        </PageLink>
      </article>
    )
  }
  if (order.notice) return <p role="status">{order.notice}</p>
  if (order.status === "guest")
    return (
      <PageLink
        className={buttonStyles({ className: "w-fit" })}
        pageId="login"
        locale={locale}
      >
        {m.login}
      </PageLink>
    )
  if (!order.review.lineCount) return <p>{m["empty-cart"]}</p>

  return (
    <div className={splitPanels}>
      <div className={`${panel} grid gap-5`}>
        <PageLink
          className="underline underline-offset-4"
          pageId="cart"
          locale={locale}
        >
          {m.cart}
        </PageLink>
        {order.restriction ? (
          <Restriction
            restriction={order.restriction}
            revision={order.revision}
            messages={m}
            actions={actions}
          />
        ) : order.review.unavailableCount > 0 ? (
          <p>{m["offer-unavailable"]}</p>
        ) : (
          <Review
            key={order.revision}
            payment={order.payment}
            revision={order.revision}
            messages={m}
            actions={actions}
          />
        )}
      </div>
      <aside className={`${panel} grid gap-4`}>
        <h2 className="text-lg font-semibold">{m["order-summary"]}</h2>
        <ul className="divide-y divide-border border-y border-border text-sm">
          {order.lines.map((line) => (
            <li
              key={line.offerId}
              className="flex min-w-0 items-start justify-between gap-3 py-3"
            >
              <span className="min-w-0 wrap-anywhere">
                {line.productName ?? line.name}
              </span>
              <bdi className="shrink-0 tabular-nums">×{line.quantity}</bdi>
            </li>
          ))}
        </ul>
        {order.review.subtotal && (
          <p className="flex flex-wrap justify-between gap-2">
            <span className="text-muted-foreground">{m.subtotal}</span>
            <bdi className="font-semibold tabular-nums">
              {order.review.subtotal}
            </bdi>
          </p>
        )}
        {order.payment && (
          <p className="flex flex-wrap justify-between gap-2 text-sm">
            <span className="text-muted-foreground">{m.tax}</span>
            <bdi>{order.payment.tax}</bdi>
          </p>
        )}
      </aside>
    </div>
  )
}

function Restriction({
  restriction,
  revision,
  actions,
  messages: m,
}: Pick<Props, "actions" | "messages"> & {
  restriction: NonNullable<Props["data"]["restriction"]>
  revision: number
}) {
  const [pending, start] = useTransition()
  const [failed, setFailed] = useState(false)
  const { market } = restriction
  return (
    <>
      <p>{restriction.message}</p>
      {market && (
        <Button
          className="w-fit"
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setFailed(false)
              try {
                const result = await actions.mutate({
                  kind: "market",
                  marketId: market.id,
                  currency: restriction.currency,
                  revision,
                })
                if (result.status !== "saved") setFailed(true)
              } catch {
                setFailed(true)
              }
            })
          }
        >
          {pending ? m.pending : m.apply}
        </Button>
      )}
      {failed && <p role="alert">{m.failed}</p>}
    </>
  )
}

function Review({
  payment,
  revision,
  actions,
  messages: m,
}: Pick<Props, "actions" | "messages"> & {
  payment?: CheckoutReview
  revision: number
}) {
  const [provider, setProvider] = useState<CheckoutGateway | null>(null)
  const [quote, setQuote] = useState<{
    result: Quote
    address: ShippingAddressInput
  } | null>(null)
  const [option, setOption] = useState("")
  const [problem, setProblem] = useState<string | null>(null)
  const [created, setCreated] = useState<string | null>(null)
  const [secure, setSecure] = useState<SecurePaymentData | null>(null)
  const [pending, start] = useTransition()
  const method =
    payment?.providers.find(({ id }) => id === provider) ??
    payment?.providers[0]
  const rate = quote?.result.options.find((item) => item.optionId === option)
  const needsQuote = payment?.delivery === "quote" && !quote
  const amount = rate?.reviewedMinor ?? payment?.reviewedMinor
  if (secure)
    return (
      <PaymentElement
        key={secure.reference}
        payment={secure}
        loading={m["loading-payment"]}
        failed={m.failed ?? m.failure}
      />
    )
  if (created)
    return (
      <p role="status">
        {m["order-created"]} <bdi>{created}</bdi>
      </p>
    )
  if ((!method || !actions.begin) && !actions.simulate)
    return <p>{m["payment-unavailable"]}</p>

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (pending) return
        const form = new FormData(event.currentTarget)
        const field = (key: string) => String(form.get(key) ?? "").trim()
        start(async () => {
          setProblem(null)
          try {
            if (needsQuote && actions.quote) {
              const result = await actions.quote(revision, form)
              if (result.status === "error") return setProblem(result.code)
              setQuote({
                result,
                address: {
                  city: field("city"),
                  street: field("street"),
                  postalCode: field("postalCode"),
                },
              })
              setOption(result.options[0]?.optionId ?? "")
            } else if (actions.begin && method && amount) {
              const address =
                payment?.delivery === "none"
                  ? null
                  : quote && rate
                    ? {
                        quoteId: quote.result.id,
                        optionId: rate.optionId,
                        address: quote.address,
                      }
                    : field("address")
              const contact = method.contactFields.length
                ? {
                    firstName: field("firstName"),
                    lastName: field("lastName"),
                    phone: field("phone"),
                    region: field("region"),
                    addressLine2: field("addressLine2"),
                  }
                : undefined
              const result = await actions.begin(
                amount,
                revision,
                address,
                method.id,
                contact
              )
              if (result.status === "ready") setSecure(result)
              else if (result.status === "hosted")
                window.location.assign(result.url)
              else if (result.status === "receipt")
                window.location.assign(result.returnPath)
              else setProblem(result.code)
            } else if (actions.simulate) {
              const result = await actions.simulate(revision, field("address"))
              if (result.status === "created") setCreated(result.id)
              else setProblem(result.code)
            }
          } catch {
            setProblem("failed")
          }
        })
      }}
    >
      <fieldset className="grid min-w-0 gap-4" disabled={pending}>
        {needsQuote && (
          <>
            {payment?.country && <p>{payment.country}</p>}
            {Object.entries(shippingFields).map(([key, label]) => (
              <Field key={key}>
                {m[label]}
                <Input name={key} required />
              </Field>
            ))}
          </>
        )}
        {quote && (
          <Field>
            {m.rates}
            <Select
              value={option}
              onChange={(event) => setOption(event.target.value)}
            >
              {quote.result.options.map((item) => (
                <option key={item.optionId} value={item.optionId}>
                  {item.carrier} · {item.shipping}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {quote && (
          <Button
            type="button"
            className="underline underline-offset-4"
            onClick={() => setQuote(null)}
          >
            {m["change-address"]}
          </Button>
        )}
        {(payment?.delivery === "address" || actions.simulate) && (
          <Field>
            {m.address}
            <Textarea name="address" required />
          </Field>
        )}
        {!needsQuote && !!payment?.providers.length && (
          <Field>
            {m.provider}
            <Select
              value={method?.id}
              onChange={(event) => {
                const selected = payment.providers.find(
                  ({ id }) => id === event.target.value
                )
                if (selected) setProvider(selected.id)
              }}
            >
              {payment.providers.map(({ id }) => (
                <option key={id} value={id}>
                  {m[id] ?? id}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {!needsQuote &&
          method?.contactFields.map((key) => (
            <Field key={key}>
              {m[contactFields[key]]}
              <Input
                name={key}
                type={key === "phone" ? "tel" : "text"}
                required={
                  key === "firstName" || key === "lastName" || key === "phone"
                }
              />
            </Field>
          ))}
        {(rate?.shipping ?? payment?.shipping) && (
          <p>
            {m.shipping} <bdi>{rate?.shipping ?? payment?.shipping}</bdi>
          </p>
        )}
        {(rate?.total ?? payment?.total) && (
          <p>
            {m.total} <bdi>{rate?.total ?? payment?.total}</bdi>
          </p>
        )}
        <Button
          type="submit"
          className="w-fit"
          disabled={
            !amount && !actions.simulate && !(needsQuote && actions.quote)
          }
        >
          {pending
            ? m.pending
            : needsQuote
              ? m.rates
              : actions.simulate
                ? m.simulate
                : m["continue-to-payment"]}
        </Button>
      </fieldset>
      {problem && <p role="alert">{m[problem] ?? m.failed}</p>}
    </form>
  )
}

function PaymentElement({
  payment,
  loading,
  failed,
}: {
  payment: SecurePaymentData
  loading?: string
  failed?: string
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
