import { getTranslations } from "@workspace/i18n/server"
import type messages from "../messages/en.json"
import type { ConnectionFields } from "@workspace/database/connections"
import {
  ActionForm,
  type ActionFormState,
} from "@workspace/ui/compositions/action-form"
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import { Switch } from "@workspace/ui/components/switch"

export async function ProviderConnectionForm({
  provider,
  fields,
  help,
  connection,
  canWrite,
  available,
  action,
}: {
  provider: string
  fields: ConnectionFields<keyof typeof messages.ProviderConnection>
  help?: string
  connection: { revision: number; options: Record<string, string> } | null
  canWrite: boolean
  available: boolean
  action: (state: ActionFormState, data: FormData) => Promise<ActionFormState>
}) {
  const t = await getTranslations("ProviderConnection")
  const { secrets, options } = fields
  return (
    <section className="grid gap-3 border-t pt-4">
      <h3 className="font-semibold">{t("title")}</h3>
      <p className="text-sm text-muted-foreground">
        {t(connection ? "savedStatus" : "notConfigured")}
      </p>
      {canWrite &&
        (available ? (
          <ActionForm
            key={connection?.revision ?? 0}
            action={action}
            labels={{
              submit: t("save"),
              pending: t("saving"),
              saved: t("saved"),
              failed: t("failed"),
              errors: {
                invalid: t("invalid"),
                unavailable: t("unavailable"),
                conflict: t("conflict"),
                verificationFailed: t("verificationFailed"),
              },
            }}
          >
            {connection && (
              <p className="text-sm text-muted-foreground">
                {t("keepSecrets")}
              </p>
            )}
            {secrets.map((field) => (
              <Field key={field}>
                <FieldLabel htmlFor={provider + "-" + field}>
                  {t(field)}
                </FieldLabel>
                <Input
                  id={provider + "-" + field}
                  name={field}
                  dir="ltr"
                  type="password"
                  autoComplete="new-password"
                  maxLength={2048}
                  required={
                    !connection && !fields.optionalSecrets?.includes(field)
                  }
                />
              </Field>
            ))}
            {options.map((field) =>
              field === "stcPay" ||
              field === "applePay" ||
              field === "immediateCapture" ||
              field === "autoCapture" ? (
                <Field key={field} orientation="horizontal">
                  <Switch
                    id={provider + "-" + field}
                    name={field}
                    defaultChecked={connection?.options[field] === "on"}
                  />
                  <FieldLabel htmlFor={provider + "-" + field}>
                    {t(field)}
                  </FieldLabel>
                </Field>
              ) : (
                <Field key={field}>
                  <FieldLabel htmlFor={provider + "-" + field}>
                    {t(field)}
                  </FieldLabel>
                  <Input
                    id={provider + "-" + field}
                    name={field}
                    dir="ltr"
                    maxLength={256}
                    defaultValue={connection?.options[field]}
                    required={!field.startsWith("applePay")}
                  />
                </Field>
              )
            )}
            {provider === "tamara" && (
              <Field>
                <FieldLabel htmlFor="tamara-verification">
                  {t("verificationReference")}
                </FieldLabel>
                <Input
                  id="tamara-verification"
                  name="verificationReference"
                  dir="ltr"
                  maxLength={36}
                />
                <FieldDescription>{t("tamaraHelp")}</FieldDescription>
              </Field>
            )}
            {help && <p className="text-sm text-muted-foreground">{help}</p>}
          </ActionForm>
        ) : (
          <p className="text-sm">{t("unavailable")}</p>
        ))}
    </section>
  )
}
