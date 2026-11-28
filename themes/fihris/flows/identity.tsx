"use client"

import { Button } from "../ui/button"
import { useActionState, useState, useTransition, type ReactNode } from "react"
import type {
  FragmentProps,
  IdentityAction,
  IdentityResult,
  SubscriptionAccountEntry,
} from "@workspace/theme-contract/definition"
import { PageLink } from "../page-link"
import type { definition } from "../manifest"

type Theme = typeof definition
type Copy = FragmentProps<"customer-account", Theme>["messages"]

function Action({
  act,
  submit,
  copy,
  children,
}: {
  act: IdentityAction
  submit?: string
  copy: Copy
  children?: ReactNode
}) {
  const [result, dispatch, pending] = useActionState(
    act,
    {} satisfies IdentityResult
  )
  return (
    <form action={dispatch} className="fihris-fields">
      <fieldset disabled={pending} className="fihris-fields">
        {children}
        <Button type="submit">{pending ? copy.busy : submit}</Button>
      </fieldset>
      {result.error && <p role="alert">{copy[result.error] ?? copy.failure}</p>}
      {result.success && <p role="status">{copy.saved}</p>}
    </form>
  )
}

export function SignIn({
  messages: m,
  actions,
  data,
  locale,
}: FragmentProps<"customer-login", Theme>) {
  return (
    <>
      <Action act={actions.authenticate} submit={m.login} copy={m}>
        <label>
          {m.identifier}
          <input name="identifier" autoComplete="username" required />
        </label>
        <label>
          {m.password}
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={data.passwordPolicy?.maxLength}
          />
        </label>
      </Action>
      <PageLink pageId="register" locale={locale} className="fihris-text-link">
        {m.register}
      </PageLink>
    </>
  )
}

export function SignUp({
  messages: m,
  actions,
  data,
  locale,
}: FragmentProps<"customer-register", Theme>) {
  return (
    <>
      <Action act={actions.authenticate} submit={m.register} copy={m}>
        <label>
          {m.name}
          <input name="name" autoComplete="name" required />
        </label>
        <label>
          {m.email}
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          {m.username}
          <input name="username" autoComplete="username" />
        </label>
        <label>
          {m.password}
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={data.passwordPolicy?.minLength}
            maxLength={data.passwordPolicy?.maxLength}
          />
        </label>
      </Action>
      <PageLink pageId="login" locale={locale} className="fihris-text-link">
        {m.login}
      </PageLink>
    </>
  )
}

export function Profile({
  locale,
  messages: m,
  actions,
  data,
}: FragmentProps<"customer-account", Theme>) {
  return (
    <div className="fihris-account-grid">
      <div className="fihris-fields">
        <p>
          <bdi>{data.email}</bdi>
        </p>
        <Action act={actions.saveProfile} submit={m.save} copy={m}>
          <label>
            {m.name}
            <input
              name="name"
              autoComplete="name"
              defaultValue={data.name}
              required
            />
          </label>
          <label>
            {m.username}
            <input
              name="username"
              autoComplete="username"
              defaultValue={data.username ?? ""}
            />
          </label>
        </Action>
        <Action act={actions.signOut} submit={m["sign-out"]} copy={m} />
      </div>
      {data.downloads && data.downloads.items.length > 0 && (
        <section className="fihris-fields">
          <h2>{m.downloads}</h2>
          <ul className="fihris-links">
            {data.downloads.items.map((file) => (
              <li key={file.href}>
                <a href={file.href}>
                  {file.title} · {file.fileName}
                </a>
              </li>
            ))}
          </ul>
          {data.downloads.next && (
            <a href={data.downloads.next.href}>{data.downloads.next.label}</a>
          )}
        </section>
      )}
      {!!data.subscriptions?.length && (
        <section className="fihris-fields">
          <h2>{m.subscriptions}</h2>
          {data.subscriptions.map((entry) => (
            <Subscription
              key={entry.id}
              entry={entry}
              actions={actions}
              locale={locale}
              copy={m}
            />
          ))}
        </section>
      )}
    </div>
  )
}

function Subscription({
  entry,
  actions,
  locale,
  copy,
}: {
  entry: SubscriptionAccountEntry
  actions: FragmentProps<"customer-account", Theme>["actions"]
  locale: string
  copy: Copy
}) {
  const [pending, start] = useTransition()
  const [result, setResult] = useState<"failure" | null>(null)
  return (
    <article className="fihris-summary">
      <h3>{entry.serviceName ?? entry.planName}</h3>
      <p>
        {entry.serviceName && <>{entry.planName} · </>}
        {entry.state}
      </p>
      {entry.paidUntil && (
        <p>
          {copy["paid-until"]}{" "}
          <time dateTime={entry.paidUntil.iso}>{entry.paidUntil.label}</time>
        </p>
      )}
      {entry.nextPaymentAt && (
        <p>
          {copy["next-payment"]}{" "}
          <time dateTime={entry.nextPaymentAt.iso}>
            {entry.nextPaymentAt.label}
          </time>
        </p>
      )}
      {entry.content && <p className="fihris-description">{entry.content}</p>}
      {entry.paymentHref && (
        <a href={entry.paymentHref} className="fihris-text-link">
          {copy["check-payment"]}
        </a>
      )}
      {entry.pendingCheckout === "resume" && actions.resumeSubscription && (
        <Action
          act={actions.resumeSubscription.bind(null, entry.id)}
          submit={copy.pay}
          copy={copy}
        />
      )}
      {entry.pendingCheckout === "start" && (
        <PageLink
          pageId="checkout"
          locale={locale}
          className="fihris-text-link"
        >
          {copy.checkout}
        </PageLink>
      )}
      {actions.manageSubscription && (
        <div className="fihris-actions">
          {entry.renewal.map((option) => (
            <button
              key={option.id}
              type="button"
              disabled={pending}
              onClick={() => {
                if (!window.confirm(option.description)) return
                start(async () => {
                  setResult(null)
                  try {
                    const saved = await actions.manageSubscription?.(
                      entry.id,
                      option.id
                    )
                    if (saved) window.location.reload()
                    else setResult("failure")
                  } catch {
                    setResult("failure")
                  }
                })
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
      {result && <p role="alert">{copy[result]}</p>}
    </article>
  )
}
