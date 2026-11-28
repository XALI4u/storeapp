import { getTranslations } from "@workspace/i18n/server"
import type { readStripeConnection } from "@workspace/payments/stripe-connection"
import { ActionForm } from "@workspace/ui/compositions/action-form"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { connectStripe } from "./actions"

export async function StripeConnectionForm({
  connection,
  canWrite,
}: {
  connection: Awaited<ReturnType<typeof readStripeConnection>>
  canWrite: boolean
}) {
  const t = await getTranslations("PaymentSettings.stripeConnection")
  return (
    <section className="grid gap-3 border-t pt-4">
      <h3 className="font-semibold">{t("title")}</h3>
      <p className="text-sm text-muted-foreground">
        {t(connection ? "linked" : "unlinked")}
      </p>
      {connection && <bdi className="text-sm">{connection.accountId}</bdi>}
      {canWrite &&
      process.env.NODE_ENV === "development" &&
      process.env.PAYMENT_ADMIN_PRIVATE_KEY ? (
        <>
          <p className="text-sm text-muted-foreground">
            {t(connection ? "replaceHelp" : "help")}
          </p>
          <ActionForm
            action={connectStripe.bind(null, connection?.revision ?? 0)}
            labels={{
              submit: t("save"),
              pending: t("pending"),
              saved: t("saved"),
              failed: t("failed"),
              errors: {
                accountMismatch: t("accountMismatch"),
                conflict: t("conflict"),
                verificationFailed: t("verificationFailed"),
                unavailable: t("vaultUnavailable"),
              },
            }}
          >
            <Label htmlFor="stripe-secret-key">{t("secretKey")}</Label>
            <Input
              id="stripe-secret-key"
              name="secretKey"
              dir="ltr"
              type="password"
              autoComplete="new-password"
              maxLength={520}
              required={!connection}
            />
            <Label htmlFor="stripe-signing-secret">{t("webhookSecret")}</Label>
            <Input
              id="stripe-signing-secret"
              name="webhookSecret"
              dir="ltr"
              type="password"
              autoComplete="new-password"
              maxLength={520}
              required={!connection}
            />
            <Label htmlFor="stripe-currencies">{t("currencies")}</Label>
            <Input
              id="stripe-currencies"
              name="currencies"
              dir="ltr"
              placeholder="SAR, USD"
              defaultValue={connection?.currencies.join(", ")}
              required
              maxLength={1024}
            />
            <Label htmlFor="stripe-api-version">{t("apiVersion")}</Label>
            <Input
              id="stripe-api-version"
              name="apiVersion"
              dir="ltr"
              defaultValue={connection?.apiVersion ?? ""}
              maxLength={40}
            />
          </ActionForm>
        </>
      ) : (
        canWrite && <p className="text-sm">{t("vaultUnavailable")}</p>
      )}
    </section>
  )
}
