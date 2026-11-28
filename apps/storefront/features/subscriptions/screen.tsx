import { getTranslations } from "@workspace/i18n/server"
import { ActionForm } from "@workspace/ui/compositions/action-form"
import { RenewalActions } from "./renewal-actions"
import { PageLink } from "../../components/page-link"
import type { Locale } from "@/i18n/config"
import {
  manageSubscription,
  resumeSubscriptionPayment,
} from "./actions"
import { subscriptionAccountView } from "./server"

export async function SubscriptionAccount({
  accountId,
  locale,
}: {
  accountId: string
  locale: Locale
}) {
  const details = await subscriptionAccountView(accountId, locale)
  if (!details.length) return null
  const t = await getTranslations({ locale, namespace: "Subscription" })
  return (
    <section className="grid gap-3">
      <h2 className="text-xl font-semibold">{t("title")}</h2>
      {details.map((entry) => (
        <article className="grid gap-3 rounded-2xl border p-5" key={entry.id}>
          {entry.serviceName && (
            <h3 className="font-semibold">{entry.serviceName}</h3>
          )}
          <p>
            {entry.planName} · {entry.state}
          </p>
          {entry.paidUntil && (
            <p>
              {t("paidUntil")}{" "}
              <time dateTime={entry.paidUntil.iso}>
                {entry.paidUntil.label}
              </time>
            </p>
          )}
          {entry.nextPaymentAt && (
            <p>
              {t("nextPayment")}{" "}
              <time dateTime={entry.nextPaymentAt.iso}>
                {entry.nextPaymentAt.label}
              </time>
            </p>
          )}
          {entry.paymentHref && (
            <a className="underline" href={entry.paymentHref}>
              {t("refreshPayment")}
            </a>
          )}
          {entry.pendingCheckout === "resume" && (
            <ActionForm
              action={resumeSubscriptionPayment.bind(null, entry.id)}
              labels={{
                submit: t("resumePayment"),
                pending: t("pending"),
                saved: t("active"),
                failed: t("unavailable"),
              }}
            />
          )}
          {entry.pendingCheckout === "start" && (
            <PageLink className="underline" locale={locale} pageId="checkout">
              {t("subscribe")}
            </PageLink>
          )}
          {!!entry.renewal.length && (
            <RenewalActions
              options={entry.renewal}
              act={manageSubscription.bind(null, locale, entry.id)}
              labels={{
                back: t("renewal.back"),
                pending: t("renewal.pending"),
                saved: t("renewal.saved"),
                failed: t("renewal.failed"),
              }}
            />
          )}
          {entry.content && (
            <section className="grid gap-2 border-t pt-4">
              <h4 className="font-semibold">{t("exclusive")}</h4>
              <p className="whitespace-pre-wrap">{entry.content}</p>
            </section>
          )}
        </article>
      ))}
    </section>
  )
}
