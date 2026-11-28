"use client"

import { Button, buttonStyles } from "../ui/button"
import { useState, useTransition } from "react"
import { useSecurePayment } from "@workspace/theme-contract/checkout"
import type {
  CheckoutAddress,
  CheckoutContact,
  CheckoutGateway,
  CheckoutQuote,
  CheckoutReview,
  FragmentProps,
  SecurePaymentData,
  ShippingAddressInput,
} from "@workspace/theme-contract/definition"
import { PageLink } from "../page-link"
import type { definition } from "../manifest"

type Props = FragmentProps<"customer-checkout", typeof definition>
type Quote = Extract<CheckoutQuote, { status: "shippingOptions" }>
const shippingFields = ["city", "street", "postalCode"] as const
const fieldLabels = {
  city: "city",
  street: "street",
  postalCode: "postal-code",
  firstName: "first-name",
  lastName: "last-name",
  phone: "phone",
  region: "region",
  addressLine2: "address-line2",
} as const
const autocomplete = {
  city: "address-level2",
  street: "street-address",
  postalCode: "postal-code",
  firstName: "given-name",
  lastName: "family-name",
  phone: "tel",
  region: "address-level1",
  addressLine2: "address-line2",
} as const

export function Checkout({ data, actions, locale, messages: m }: Props) {
  if (data.receipt)
    return (
      <section className="fihris-summary">
        <h2 role="status">{m[data.receipt.status]}</h2>
        <p>
          <bdi>{data.receipt.reference}</bdi>
        </p>
        <p>
          {m.total} <bdi>{data.receipt.total}</bdi>
        </p>
        {data.receipt.downloads && (
          <ul className="fihris-links">
            {data.receipt.downloads.items.map((file) => (
              <li key={file.href}>
                <a href={file.href}>{file.title}</a>
              </li>
            ))}
          </ul>
        )}
        <PageLink pageId="cart" locale={locale} className="fihris-text-link">
          {m["go-to-bag"]}
        </PageLink>
      </section>
    )
  if (data.notice) return <p role="status">{data.notice}</p>
  if (data.status === "guest")
    return (
      <PageLink pageId="login" locale={locale} className={buttonStyles()}>
        {m["sign-in-gate"]}
      </PageLink>
    )
  if (!data.review.lineCount) return <p>{m["bag-empty"]}</p>
  return (
    <div className="fihris-order-grid">
      <section className="fihris-fields">
        {data.restriction ? (
          <Restriction
            revision={data.revision}
            restriction={data.restriction}
            actions={actions}
            messages={m}
          />
        ) : data.review.unavailableCount ? (
          <p>{m["line-unavailable"]}</p>
        ) : (
          <Payment
            key={data.revision}
            revision={data.revision}
            payment={data.payment}
            actions={actions}
            messages={m}
          />
        )}
      </section>
      <aside className="fihris-summary">
        <h2>{m.review}</h2>
        <ul className="fihris-bag-lines">
          {data.lines.map((line) => (
            <li key={line.offerId}>
              {line.productName ?? line.name} × <bdi>{line.quantity}</bdi>
              {line.line && <bdi>{line.line}</bdi>}
            </li>
          ))}
        </ul>
        {data.review.subtotal && (
          <p>
            {m.subtotal} <bdi>{data.review.subtotal}</bdi>
          </p>
        )}
        {data.payment && (
          <p>
            {m.tax} <bdi>{data.payment.tax}</bdi>
          </p>
        )}
        <PageLink pageId="cart" locale={locale} className="fihris-text-link">
          {m["go-to-bag"]}
        </PageLink>
      </aside>
    </div>
  )
}

function Restriction({
  revision,
  restriction,
  actions,
  messages: m,
}: Pick<Props, "actions" | "messages"> & {
  revision: number
  restriction: NonNullable<Props["data"]["restriction"]>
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
                  revision,
                  currency: restriction.currency,
                })
                if (result.status !== "saved") setFailed(true)
              } catch {
                setFailed(true)
              }
            })
          }
        >
          {pending ? m.busy : m.apply}
        </Button>
      )}
      {failed && <p role="alert">{m.failure}</p>}
    </>
  )
}

function Payment({
  payment,
  revision,
  actions,
  messages: m,
}: Pick<Props, "actions" | "messages"> & {
  payment?: CheckoutReview
  revision: number
}) {
  const [provider, setProvider] = useState<CheckoutGateway | null>(null)
  const [quoted, setQuoted] = useState<{
    result: Quote
    address: ShippingAddressInput
  } | null>(null)
  const [optionId, setOptionId] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<string | null>(null)
  const [secure, setSecure] = useState<SecurePaymentData | null>(null)
  const [pending, start] = useTransition()
  const method =
    payment?.providers.find(({ id }) => id === provider) ??
    payment?.providers[0]
  const selected = method?.id
  const contactFields = method?.contactFields ?? []
  const option = quoted?.result.options.find(
    (rate) => rate.optionId === optionId
  )
  const total = option?.total ?? payment?.total
  const minor = option?.reviewedMinor ?? payment?.reviewedMinor

  if (secure)
    return (
      <PaymentElement
        key={secure.reference}
        payment={secure}
        loading={m["payment-loading"]}
        failed={m.failed ?? m.failure}
      />
    )
  if (receipt)
    return (
      <p role="status">
        {m.created} <bdi>{receipt}</bdi>
      </p>
    )
  if (!selected && !actions.simulate) return <p>{m.unavailable}</p>

  return (
    <form
      className="fihris-fields"
      onSubmit={(event) => {
        event.preventDefault()
        if (pending) return
        const input = new FormData(event.currentTarget)
        const read = (key: string) => String(input.get(key) ?? "").trim()
        start(async () => {
          setError(null)
          try {
            if (payment?.delivery === "quote" && !quoted && actions.quote) {
              const result = await actions.quote(revision, input)
              if (result.status === "error") return setError(result.code)
              setQuoted({
                result,
                address: {
                  city: read("city"),
                  street: read("street"),
                  postalCode: read("postalCode"),
                },
              })
              setOptionId(result.options[0]?.optionId ?? "")
              return
            }
            if (selected && minor && actions.begin) {
              const address: CheckoutAddress =
                payment?.delivery === "none"
                  ? null
                  : quoted && option
                    ? {
                        quoteId: quoted.result.id,
                        optionId: option.optionId,
                        address: quoted.address,
                      }
                    : read("address")
              const buyer: CheckoutContact | undefined =
                contactFields.length > 0
                  ? {
                      firstName: read("firstName"),
                      lastName: read("lastName"),
                      phone: read("phone"),
                      region: read("region"),
                      addressLine2: read("addressLine2"),
                    }
                  : undefined
              const result = await actions.begin(
                minor,
                revision,
                address,
                selected,
                buyer
              )
              switch (result.status) {
                case "ready":
                  return setSecure(result)
                case "hosted":
                  return window.location.assign(result.url)
                case "receipt":
                  return window.location.assign(result.returnPath)
                case "error":
                  return setError(result.code)
              }
            }
            if (actions.simulate) {
              const result = await actions.simulate(revision, read("address"))
              if (result.status === "created") setReceipt(result.id)
              else setError(result.code)
            }
          } catch {
            setError("failed")
          }
        })
      }}
    >
      <fieldset disabled={pending} className="fihris-fields">
        {payment?.delivery === "quote" ? (
          quoted ? (
            <div className="fihris-fields">
              <label>
                {m.rates}
                <select
                  value={optionId}
                  onChange={(event) => setOptionId(event.target.value)}
                  required
                >
                  {quoted.result.options.map((rate) => (
                    <option key={rate.optionId} value={rate.optionId}>
                      {[rate.carrier, rate.serviceName, rate.shipping]
                        .filter(Boolean)
                        .join(" · ")}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="fihris-text-link"
                onClick={() => setQuoted(null)}
              >
                {m.address}
              </button>
            </div>
          ) : (
            <div className="fihris-fields">
              <p>{payment.country}</p>
              {shippingFields.map((key) => (
                <label key={key}>
                  {m[fieldLabels[key]]}
                  <input name={key} autoComplete={autocomplete[key]} required />
                </label>
              ))}
            </div>
          )
        ) : (
          (payment?.delivery === "address" || actions.simulate) && (
            <label>
              {m.address}
              <textarea name="address" autoComplete="street-address" required />
            </label>
          )
        )}
        {selected && (payment?.delivery !== "quote" || quoted) && (
          <label>
            {m.provider}
            <select
              value={selected}
              onChange={(event) => {
                const next = payment?.providers.find(
                  ({ id }) => id === event.target.value
                )
                if (next) setProvider(next.id)
              }}
            >
              {payment?.providers.map(({ id }) => (
                <option key={id} value={id}>
                  {m[id]}
                </option>
              ))}
            </select>
          </label>
        )}
        {contactFields.length > 0 &&
          (payment?.delivery !== "quote" || quoted) &&
          contactFields.map((key) => (
            <label key={key}>
              {m[fieldLabels[key]]}
              <input
                name={key}
                autoComplete={autocomplete[key]}
                required={
                  key === "firstName" || key === "lastName" || key === "phone"
                }
              />
            </label>
          ))}
        {(option?.shipping ?? payment?.shipping) && (
          <p>
            {m.rates} <bdi>{option?.shipping ?? payment?.shipping}</bdi>
          </p>
        )}
        {total && (
          <p>
            {m.total} <bdi>{total}</bdi>
          </p>
        )}
        <Button
          type="submit"

          disabled={
            !actions.simulate &&
            !minor &&
            !(payment?.delivery === "quote" && !quoted && actions.quote)
          }
        >
          {pending
            ? m.busy
            : actions.simulate
              ? m.simulate
              : payment?.delivery === "quote" && !quoted
                ? m.rates
                : m.pay}
        </Button>
      </fieldset>
      {error && <p role="alert">{m[error] ?? m.failure}</p>}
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
      <div ref={ref} data-fihris-secure />
    </>
  )
}
