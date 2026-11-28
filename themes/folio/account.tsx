"use client"

import { Button } from "./ui/button"
import { useActionState, useState, useTransition, type ReactNode } from "react"
import { PageLink } from "./page-link"
import type {
  FragmentProps,
  IdentityAction,
  IdentityResult,
  SubscriptionAccountEntry,
} from "@workspace/theme-contract/definition"
import type { definition } from "./manifest"

type Props = FragmentProps<"customer-account", typeof definition>

function Apply({
  action,
  label,
  messages: m,
  children,
}: {
  action: IdentityAction
  label?: string
  messages: Props["messages"]
  children?: ReactNode
}) {
  const [result, submit, pending] = useActionState(
    action,
    {} satisfies IdentityResult
  )
  return (
    <form action={submit} className="folio-auth">
      <fieldset disabled={pending}>
        {children}
        <Button type="submit">{pending ? m.pending : label}</Button>
      </fieldset>
      {result.error && <p role="alert">{m.failed}</p>}
      {result.success && <p role="status">{m.saved}</p>}
    </form>
  )
}

function Subscription({
  row,
  actions,
  messages: m,
  locale,
}: Pick<Props, "actions" | "locale" | "messages"> & {
  row: SubscriptionAccountEntry
}) {
  const [pending, start] = useTransition()
  const [failed, setFailed] = useState(false)
  return (
    <li className="folio-stack">
      <h3>{row.serviceName ?? row.planName}</h3>
      <p>
        {row.planName} · {row.state}
      </p>
      {row.paidUntil && (
        <time dateTime={row.paidUntil.iso}>{row.paidUntil.label}</time>
      )}
      {row.content && <p className="folio-description">{row.content}</p>}
      {row.paymentHref && (
        <a href={row.paymentHref} className="folio-link">
          {m.checkout}
        </a>
      )}
      {row.pendingCheckout === "resume" && actions.resumeSubscription && (
        <Apply
          action={actions.resumeSubscription.bind(null, row.id)}
          label={m.checkout}
          messages={m}
        />
      )}
      {row.pendingCheckout === "start" && (
        <PageLink pageId="checkout" locale={locale} className="folio-link">
          {m.checkout}
        </PageLink>
      )}
      {actions.manageSubscription && (
        <div className="folio-tags">
          {row.renewal.map((option) => (
            <button
              type="button"
              key={option.id}
              disabled={pending}
              onClick={() => {
                if (!window.confirm(option.description)) return
                start(async () => {
                  setFailed(false)
                  try {
                    if (await actions.manageSubscription?.(row.id, option.id))
                      window.location.reload()
                    else setFailed(true)
                  } catch {
                    setFailed(true)
                  }
                })
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
      {failed && <p role="alert">{m.failed}</p>}
    </li>
  )
}

export function Account({ data, actions, messages: m, locale }: Props) {
  return (
    <div className="folio-account-view">
      <section className="folio-stack">
        <h2>{m.downloads}</h2>
        {!!data.downloads?.items.length && (
          <ul className="folio-index">
            {data.downloads.items.map((item) => (
              <li key={item.href}>
                <a href={item.href}>
                  <span>{item.title}</span>
                  <small>{item.fileName}</small>
                </a>
              </li>
            ))}
          </ul>
        )}
        {data.downloads?.next && (
          <a className="folio-link" href={data.downloads.next.href}>
            {data.downloads.next.label}
          </a>
        )}
        {!!data.subscriptions?.length && (
          <>
            <h2>{m.subscriptions}</h2>
            <ul className="folio-stack">
              {data.subscriptions.map((row) => (
                <Subscription
                  key={row.id}
                  row={row}
                  actions={actions}
                  messages={m}
                  locale={locale}
                />
              ))}
            </ul>
          </>
        )}
      </section>
      <aside className="folio-purchase folio-stack">
        <p>
          <bdi>{data.email}</bdi>
        </p>
        <Apply action={actions.saveProfile} label={m.save} messages={m}>
          <label>
            {m.name}
            <input
              name="name"
              defaultValue={data.name}
              autoComplete="name"
              required
            />
          </label>
          <label>
            {m.username}
            <input
              name="username"
              defaultValue={data.username ?? ""}
              autoComplete="username"
            />
          </label>
        </Apply>
        <Apply action={actions.signOut} label={m["sign-out"]} messages={m} />
      </aside>
    </div>
  )
}
