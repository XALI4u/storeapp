"use client"

import { Button, buttonStyles } from "./ui/button"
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
      <article className="folio-totals folio-stack">
        <h2 role="status">{m[receipt.status]}</h2>
        <p>
          <bdi>{receipt.reference}</bdi>
        </p>
        <p>
          {m.total} <bdi>{receipt.total}</bdi>
        </p>
        {receipt.downloads && (
          <ul className="folio-index">
            {receipt.downloads.items.map((item) => (
              <li key={item.href}>
                <a href={item.href}>{item.title}</a>
              </li>
            ))}
          </ul>
        )}
        <PageLink className="folio-link" pageId="cart" locale={locale}>
          {m.cart}
        </PageLink>
      </article>
    )
  }
  if (order.notice) return <p role="status">{order.notice}</p>
  if (order.status === "guest")
    return (
      <PageLink className={buttonStyles()} pageId="login" locale={locale}>
        {m.login}
      </PageLink>
    )
  if (!order.review.lineCount) return <p>{m["empty-cart"]}</p>

  return (
    <div className="folio-account-view">
      <div className="folio-stack">
        <PageLink className="folio-link" pageId="cart" locale={locale}>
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
      <aside className="folio-totals folio-stack">
        <ul>
          {order.lines.map((line) => (
            <li key={line.offerId}>
              {line.productName ?? line.name} × <bdi>{line.quantity}</bdi>
            </li>
          ))}
        </ul>
        {order.review.subtotal && (
          <p>
            {m.subtotal} <bdi>{order.review.subtotal}</bdi>
          </p>
        )}
        {order.payment && (
          <p>
            {m.tax} <bdi>{order.payment.tax}</bdi>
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
      className="folio-auth"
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
      <fieldset disabled={pending}>
        {needsQuote && (
          <>
            {payment?.country && <p>{payment.country}</p>}
            {Object.entries(shippingFields).map(([key, label]) => (
              <label key={key}>
                {m[label]}
                <input name={key} required />
              </label>
            ))}
          </>
        )}
        {quote && (
          <label>
            {m.rates}
            <select
              value={option}
              onChange={(event) => setOption(event.target.value)}
            >
              {quote.result.options.map((item) => (
                <option key={item.optionId} value={item.optionId}>
                  {item.carrier} · {item.shipping}
                </option>
              ))}
            </select>
          </label>
        )}
        {quote && (
          <button
            type="button"
            className="folio-link"
            onClick={() => setQuote(null)}
          >
            {m["change-address"]}
          </button>
        )}
        {(payment?.delivery === "address" || actions.simulate) && (
          <label>
            {m.address}
            <textarea name="address" required />
          </label>
        )}
        {!needsQuote && !!payment?.providers.length && (
          <label>
            {m.provider}
            <select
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
            </select>
          </label>
        )}
        {!needsQuote &&
          method?.contactFields.map((key) => (
            <label key={key}>
              {m[contactFields[key]]}
              <input
                name={key}
                type={key === "phone" ? "tel" : "text"}
                required={
                  key === "firstName" || key === "lastName" || key === "phone"
                }
              />
            </label>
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
