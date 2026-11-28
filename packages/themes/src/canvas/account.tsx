"use client"

import { Button } from "./ui/button"
import { Field, Input } from "./ui/field"
import { useActionState, useState, useTransition, type ReactNode } from "react"
import { panel, splitPanels } from "./presentation"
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
  variant,
}: {
  action: IdentityAction
  label?: string
  messages: Props["messages"]
  children?: ReactNode
  variant?: "outline"
}) {
  const [result, submit, pending] = useActionState(
    action,
    {} satisfies IdentityResult
  )
  return (
    <form action={submit} className="grid gap-4">
      <fieldset className="grid min-w-0 gap-4" disabled={pending}>
        {children}
        <Button className="w-fit" type="submit" variant={variant}>
          {pending ? m.pending : label}
        </Button>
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
    <li className="grid min-w-0 gap-2 border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0">
      <h3 className="font-semibold wrap-anywhere">
        {row.serviceName ?? row.planName}
      </h3>
      <p>
        {row.planName} · {row.state}
      </p>
      {row.paidUntil && (
        <time dateTime={row.paidUntil.iso}>{row.paidUntil.label}</time>
      )}
      {row.content && (
        <p className="whitespace-pre-line text-muted-foreground">
          {row.content}
        </p>
      )}
      {row.paymentHref && (
        <a href={row.paymentHref} className="underline underline-offset-4">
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
        <PageLink
          pageId="checkout"
          locale={locale}
          className="underline underline-offset-4"
        >
          {m.checkout}
        </PageLink>
      )}
      {actions.manageSubscription && (
        <div className="flex flex-wrap gap-3">
          {row.renewal.map((option) => (
            <Button
              type="button"
              variant="outline"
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
            </Button>
          ))}
        </div>
      )}
      {failed && <p role="alert">{m.failed}</p>}
    </li>
  )
}

export function Account({ data, actions, messages: m, locale }: Props) {
  return (
    <div className={splitPanels}>
      <section className={`${panel} grid gap-5`}>
        <div className="grid gap-1 border-b border-border pb-4">
          <h2 className="text-lg font-semibold">{m["profile-details"]}</h2>
          <p className="text-sm wrap-anywhere text-muted-foreground">
            <bdi>{data.email}</bdi>
          </p>
        </div>
        <Apply action={actions.saveProfile} label={m.save} messages={m}>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <Field>
              {m.name}
              <Input
                name="name"
                defaultValue={data.name}
                autoComplete="name"
                required
              />
            </Field>
            <Field>
              {m.username}
              <Input
                name="username"
                defaultValue={data.username ?? ""}
                autoComplete="username"
              />
            </Field>
          </div>
        </Apply>
        <div className="border-t border-border pt-4">
          <Apply
            action={actions.signOut}
            label={m["sign-out"]}
            messages={m}
            variant="outline"
          />
        </div>
      </section>
      <div className="grid min-w-0 gap-4">
        <section className={`${panel} grid gap-4`}>
          <h2 className="text-lg font-semibold">{m.downloads}</h2>
          {data.downloads?.items.length ? (
            <ul className="divide-y divide-border">
              {data.downloads.items.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    className="grid min-w-0 gap-1 rounded-md px-2 py-3 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="font-medium wrap-anywhere">
                      {item.title}
                    </span>
                    <small className="wrap-anywhere text-muted-foreground">
                      <bdi>{item.fileName}</bdi>
                    </small>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              {m["empty-downloads"]}
            </p>
          )}
          {data.downloads?.next && (
            <a
              className="w-fit text-sm underline underline-offset-4"
              href={data.downloads.next.href}
            >
              {data.downloads.next.label}
            </a>
          )}
        </section>
        {!!data.subscriptions?.length && (
          <section className={`${panel} grid gap-4`}>
            <h2 className="text-lg font-semibold">{m.subscriptions}</h2>
            <ul className="grid min-w-0">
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
          </section>
        )}
      </div>
    </div>
  )
}
