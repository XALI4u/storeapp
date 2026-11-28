import { headers } from "next/headers"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { connectDatabase } from "@workspace/database/server"
import { shippingFields, providerConnectionStatus } from "@workspace/shipping/connections"
import { getLocale, getTranslations } from "@workspace/i18n/server"
import { REGION_CODES } from "@workspace/commerce/markets"
import { readShippingSettings } from "@workspace/shipping/settings"
import { Badge } from "@workspace/ui/components/badge"
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { Switch } from "@workspace/ui/components/switch"
import { ActionForm } from "@workspace/ui/compositions/action-form"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { getAdminAuth } from "@/features/auth/server"
import { getAuthConfig } from "@/server/auth-config"
import { connectOto, updateShippingSettings } from "./actions"
import { ProviderConnectionForm } from "@/components/provider-connection-form"
import { ShippingEditor } from "./editor"

export async function ShippingSettingsScreen() {
  const auth = getAdminAuth()
  const request = await headers()
  if ((await auth.getAccess(request, [C.shippingRead])).status !== "authorized")
    return <AccessDenied />
  const { db } = await connectDatabase(getAuthConfig().database)
  const [record, write, locale, t, connection] = await Promise.all([
    readShippingSettings(db),
    auth.getAccess(request, [C.shippingWrite]),
    getLocale(),
    getTranslations("ShippingSettings"),
    providerConnectionStatus(db, "oto"),
  ])
  const origin = record.settings?.origin
  const oto = record.settings?.providers?.oto
  const canWrite = write.status === "authorized"
  const connectionLabels = await getTranslations("ProviderConnection")
  const labels = {
    submit: t("save"),
    pending: t("saving"),
    saved: t("saved"),
    failed: t("failed"),
  }
  const display = new Intl.DisplayNames(locale, { type: "region" })
  const countries = Object.fromEntries(
    REGION_CODES.map((code) => [code, display.of(code) ?? code])
  )
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{t("origin")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5">
          <p className="text-sm text-muted-foreground">
            {origin
              ? [
                  origin.street,
                  origin.city,
                  origin.postalCode,
                  countries[origin.country],
                ].join(" · ")
              : t("missingOrigin")}
          </p>
        </CardContent>
        {canWrite && (
          <CardFooter>
            <ShippingEditor
              title={t("origin")}
              edit={t("edit")}
              close={t("close")}
            >
              <ActionForm
                key={record.revision}
                action={updateShippingSettings.bind(
                  null,
                  record.revision,
                  "origin"
                )}
                labels={labels}
              >
                <div className="grid gap-4">
                  <Field>
                    <FieldLabel htmlFor="shipping-country">
                      {t("country")}
                    </FieldLabel>
                    <Select
                      name="country"
                      items={countries}
                      defaultValue={origin?.country ?? null}
                      required
                    >
                      <SelectTrigger id="shipping-country">
                        <SelectValue placeholder={t("chooseCountry")} />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(countries).map(([code, label]) => (
                          <SelectItem key={code} value={code}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  {(["city", "street", "postalCode"] as const).map((field) => (
                    <Field key={field}>
                      <FieldLabel htmlFor={field}>{t(field)}</FieldLabel>
                      <Input
                        id={field}
                        name={field}
                        defaultValue={origin?.[field]}
                        required
                      />
                    </Field>
                  ))}
                </div>
              </ActionForm>
            </ShippingEditor>
          </CardFooter>
        )}
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>OTO</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">{t("sandbox")}</Badge>
            <Badge variant={oto?.enabled ? "default" : "secondary"}>
              {t(oto?.enabled ? "enabled" : "disabled")}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="grid gap-2">
          <p className="text-sm text-muted-foreground">{t("otoDescription")}</p>
          <a
            href="https://support.tryoto.com/sandbox-account-setup"
            target="_blank"
            rel="noreferrer"
            className="w-fit text-sm underline"
          >
            {t("documentation")}
          </a>
        </CardContent>
        {canWrite && (
          <CardFooter>
            <ShippingEditor title="OTO" edit={t("editOto")} close={t("close")}>
              <ActionForm
                key={record.revision}
                action={updateShippingSettings.bind(
                  null,
                  record.revision,
                  "oto"
                )}
                labels={labels}
              >
                <div className="grid gap-4">
                  <Field orientation="horizontal">
                    <Switch
                      id="oto-enabled"
                      name="otoEnabled"
                      defaultChecked={oto?.enabled}
                    />
                    <FieldLabel htmlFor="oto-enabled">
                      {t("enableOto")}
                    </FieldLabel>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="oto-currency">
                      {t("accountCurrency")}
                    </FieldLabel>
                    <Input
                      id="oto-currency"
                      name="accountCurrency"
                      dir="ltr"
                      maxLength={3}
                      pattern="[A-Z]{3}"
                      defaultValue={oto?.accountCurrency}
                      required
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="oto-volume">
                      {t("volumetricDivisor")}
                    </FieldLabel>
                    <Input
                      id="oto-volume"
                      name="volumetricDivisor"
                      type="number"
                      min={1}
                      step={1}
                      defaultValue={oto?.volumetricDivisor}
                      required
                    />
                    <FieldDescription>{t("volumetricHelp")}</FieldDescription>
                  </Field>
                  {(["timeoutMs", "quoteValiditySeconds"] as const).map(
                    (field) => (
                      <Field key={field}>
                        <FieldLabel htmlFor={field}>{t(field)}</FieldLabel>
                        <Input
                          id={field}
                          name={field}
                          type="number"
                          min={1}
                          step={1}
                          defaultValue={oto?.[field]}
                          required
                        />
                      </Field>
                    )
                  )}
                </div>
              </ActionForm>
            </ShippingEditor>
          </CardFooter>
        )}
        <CardContent>
          <ProviderConnectionForm
            provider="oto"
            fields={shippingFields.oto}
            help={connectionLabels("otoHelp")}
            connection={connection}
            canWrite={canWrite}
            available={process.env.NODE_ENV === "development" && Boolean(oto && process.env.SHIPPING_VAULT_KEYS)}
            action={connectOto.bind(null, connection?.revision ?? 0)}
          />
        </CardContent>
      </Card>
    </div>
  )
}
