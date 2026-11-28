"use client"

import { Button, buttonStyles } from "./ui/button"
import { useActionState } from "react"
import type {
  FragmentProps,
  IdentityResult,
} from "@workspace/theme-contract/definition"
import { PageLink } from "./page-link"
import type { definition } from "./manifest"

type Props = FragmentProps<"subscription-checkout", typeof definition>
type Plan = Props["data"]["services"][number]["plans"][number]

function Subscribe({
  action,
  service,
  plan,
  messages: m,
}: {
  action: Props["actions"]["beginPlan"]
  service: string
  plan: Plan
  messages: Props["messages"]
}) {
  const [result, submit, pending] = useActionState(
    action,
    {} satisfies IdentityResult
  )
  return (
    <form action={submit} aria-busy={pending}>
      <input type="hidden" name="serviceId" value={service} />
      <input type="hidden" name="planId" value={plan.id} />
      <input type="hidden" name="revision" value={plan.revision} />
      <Button type="submit" disabled={pending}>
        {pending ? m.pending : m.subscribe}
      </Button>
      {result.error && <p role="alert">{m[result.error] ?? m.failed}</p>}
    </form>
  )
}

export function Plans({ data, locale, actions, messages: m }: Props) {
  if (!data.services.some((service) => service.plans.length))
    return <p role="status">{m.empty}</p>
  return (
    <div className="majlis-services">
      {data.services.map(
        (service) =>
          service.plans.length > 0 && (
            <section
              key={service.id}
              className="majlis-service"
              aria-labelledby={`service-${service.id}`}
            >
              <h2 id={`service-${service.id}`}>{service.name}</h2>
              <ul>
                {service.plans.map((plan) => (
                  <li key={plan.id} className="majlis-plan">
                    <div>
                      <h3>{plan.name}</h3>
                      {plan.description && <p>{plan.description}</p>}
                    </div>
                    <p className="majlis-price">
                      <bdi>{plan.monthlyPrice}</bdi> <small>{m.monthly}</small>
                    </p>
                    {plan.availability === "available" ? (
                      <Subscribe
                        action={actions.beginPlan}
                        service={service.id}
                        plan={plan}
                        messages={m}
                      />
                    ) : plan.availability === "sign-in" ? (
                      <PageLink
                        pageId="login"
                        locale={locale}
                        className={buttonStyles}
                      >
                        {m.login}
                      </PageLink>
                    ) : plan.availability === "subscribed" ? (
                      <PageLink
                        pageId="account"
                        locale={locale}
                        className="majlis-link"
                      >
                        {m.subscribed}
                      </PageLink>
                    ) : (
                      <p>{m.unavailable}</p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )
      )}
    </div>
  )
}
