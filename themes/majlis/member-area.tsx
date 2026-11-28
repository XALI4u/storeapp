"use client"

import { Button } from "./ui/button"
import { useActionState, useState, useTransition, type ReactNode } from "react"
import type {
  FragmentProps,
  IdentityAction,
  IdentityResult,
  SubscriptionAccountEntry,
} from "@workspace/theme-contract/definition"
import { PageLink } from "./page-link"
import type { definition } from "./manifest"

type Props = FragmentProps<"customer-account", typeof definition>

function MemberForm({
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
    <form action={submit} className="majlis-auth">
      <fieldset disabled={pending}>
        {children}
        <Button type="submit">{pending ? m.pending : label}</Button>
      </fieldset>
      {result.error && <p role="alert">{m["auth-failed"]}</p>}
      {result.success && <p role="status">{m.saved}</p>}
    </form>
  )
}

function Membership({
  entry,
  actions,
  messages: m,
  locale,
}: Pick<Props, "actions" | "locale" | "messages"> & {
  entry: SubscriptionAccountEntry
}) {
  const [pending, start] = useTransition()
  const [failed, setFailed] = useState(false)
  return (
    <article className="majlis-member-card">
      <header>
        {entry.serviceName && <p>{entry.serviceName}</p>}
        <h3>{entry.planName}</h3>
        <p>{entry.state}</p>
      </header>
      {entry.paidUntil && (
        <p>
          {m["paid-until"]}{" "}
          <time dateTime={entry.paidUntil.iso}>{entry.paidUntil.label}</time>
        </p>
      )}
      {entry.nextPaymentAt && (
        <p>
          {m["next-payment"]}{" "}
          <time dateTime={entry.nextPaymentAt.iso}>
            {entry.nextPaymentAt.label}
          </time>
        </p>
      )}
      {entry.content && (
        <section className="majlis-exclusive">
          <h4>{m.exclusive}</h4>
          <p>{entry.content}</p>
        </section>
      )}
      {entry.paymentHref && (
        <a className="majlis-link" href={entry.paymentHref}>
          {m["check-payment"]}
        </a>
      )}
      {entry.pendingCheckout === "resume" && actions.resumeSubscription && (
        <MemberForm
          action={actions.resumeSubscription.bind(null, entry.id)}
          label={m.subscribe}
          messages={m}
        />
      )}
      {entry.pendingCheckout === "start" && (
        <PageLink className="majlis-link" pageId="checkout" locale={locale}>
          {m.subscribe}
        </PageLink>
      )}
      {actions.manageSubscription && entry.renewal.length > 0 && (
        <div className="majlis-renewal">
          {entry.renewal.map((option) => (
            <button
              key={option.id}
              type="button"
              className="majlis-link"
              disabled={pending}
              onClick={() => {
                if (!window.confirm(option.description)) return
                start(async () => {
                  setFailed(false)
                  try {
                    if (await actions.manageSubscription?.(entry.id, option.id))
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
          {failed && <p role="alert">{m["auth-failed"]}</p>}
        </div>
      )}
    </article>
  )
}

export function MemberArea({ data, actions, locale, messages: m }: Props) {
  return (
    <div className="majlis-member-area">
      <div className="majlis-member-list">
        {!!data.subscriptions?.length && (
          <section aria-label={m.manage} className="majlis-member-list">
            {data.subscriptions.map((entry) => (
              <Membership
                key={entry.id}
                entry={entry}
                actions={actions}
                messages={m}
                locale={locale}
              />
            ))}
          </section>
        )}
        {data.downloads && data.downloads.items.length > 0 && (
          <section className="majlis-member-card">
            <h2>{m.downloads}</h2>
            <ul>
              {data.downloads.items.map((item) => (
                <li key={item.href}>
                  <a className="majlis-link" href={item.href}>
                    {item.title}
                  </a>
                </li>
              ))}
            </ul>
            {data.downloads.next && (
              <a className="majlis-link" href={data.downloads.next.href}>
                {data.downloads.next.label}
              </a>
            )}
          </section>
        )}
      </div>
      <aside className="majlis-profile">
        <p>
          <bdi>{data.email}</bdi>
        </p>
        <MemberForm action={actions.saveProfile} label={m.save} messages={m}>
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
        </MemberForm>
        <MemberForm
          action={actions.signOut}
          label={m["sign-out"]}
          messages={m}
        />
      </aside>
    </div>
  )
}
