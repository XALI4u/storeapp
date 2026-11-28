import { Suspense } from "react"
import { refresh } from "next/cache"
import { headers } from "next/headers"
import { getLocale, getTranslations } from "@workspace/i18n/server"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { REGION_CODES } from "@workspace/commerce/markets"
import { CURRENCY_DIGITS } from "@workspace/commerce/money"
import {
  ActionForm,
  type ActionFormState,
} from "@workspace/ui/compositions/action-form"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { Label } from "@workspace/ui/components/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { getAdminAuth } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import {
  getStorePricingSettings,
  saveStorePricingSettings,
  publishPriceChanges,
} from "@/features/pricing/server"
import { FeatureSkeleton } from "@/components/feature-skeleton"
import { buttonVariants } from "@workspace/ui/components/button"
import { Link } from "@/i18n/navigation"
import { routes } from "@/config/routes"

async function saveSettings(
  revision: number,
  _state: ActionFormState,
  form: FormData
) {
  "use server"
  try {
    const current = await getStorePricingSettings()
    const country = form.get("country")
    const currency = current?.settings?.currency ?? form.get("currency")
    if (typeof country !== "string" || typeof currency !== "string")
      return { error: "invalid" }
    await saveStorePricingSettings(revision, { country, currency })
    const published = await publishPriceChanges()
    refresh()
    return published ? { success: true } : { error: "revalidation" }
  } catch {
    return { error: "failed" }
  }
}

async function SettingsForm() {
  const request = await headers()
  const auth = getAdminAuth()
  if ((await auth.getAccess(request, [C.pricingRead])).status !== "authorized")
    return <AccessDenied />
  const [record, write, locale, t] = await Promise.all([
    getStorePricingSettings(),
    auth.getAccess(request, [C.pricingWrite]),
    getLocale(),
    getTranslations("StoreSettings"),
  ])
  if (!record)
    return (
      <Alert>
        <AlertDescription>{t("notInitialized")}</AlertDescription>
      </Alert>
    )
  const { settings } = record
  const canWrite = write.status === "authorized"
  const regions = new Intl.DisplayNames(locale, { type: "region" })
  const currencies = new Intl.DisplayNames(locale, { type: "currency" })
  if (!canWrite)
    return (
      <p>
        {settings
          ? `${regions.of(settings.country)} · ${settings.currency}`
          : t("unconfigured")}
      </p>
    )

  return (
    <div className="max-w-md">
      <ActionForm
        key={record.revision}
        action={saveSettings.bind(null, record.revision)}
        labels={{
          submit: t("save"),
          pending: t("saving"),
          saved: t("saved"),
          failed: t("failed"),
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="store-country">{t("country")}</Label>
          <Select
            name="country"
            items={Object.fromEntries(
              REGION_CODES.map((code) => [code, regions.of(code) ?? code])
            )}
            defaultValue={settings?.country ?? null}
            required
          >
            <SelectTrigger id="store-country">
              <SelectValue placeholder={t("chooseCountry")} />
            </SelectTrigger>
            <SelectContent>
              {REGION_CODES.map((country) => (
                <SelectItem key={country} value={country}>
                  {regions.of(country)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="store-currency">{t("currency")}</Label>
          {settings ? (
            <p id="store-currency">
              {currencies.of(settings.currency)} ({settings.currency})
            </p>
          ) : (
            <Select
              name="currency"
              items={Object.fromEntries(
                Object.keys(CURRENCY_DIGITS).map((code) => [
                  code,
                  currencies.of(code) ?? code,
                ])
              )}
              required
            >
              <SelectTrigger id="store-currency">
                <SelectValue placeholder={t("chooseCurrency")} />
              </SelectTrigger>
              <SelectContent>
                {Object.keys(CURRENCY_DIGITS).map((currency) => (
                  <SelectItem key={currency} value={currency}>
                    {currencies.of(currency)} ({currency})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <p className="text-sm text-muted-foreground">{t("currencyHelp")}</p>
        </div>
      </ActionForm>
    </div>
  )
}

export default async function Page() {
  const [t, shipping] = await Promise.all([
    getTranslations("StoreSettings"),
    getTranslations("ShippingSettings"),
  ])
  return (
    <section className="grid gap-6 p-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <Link
        href={routes.shipping}
        className={buttonVariants({ variant: "outline", className: "w-fit" })}
      >
        {shipping("title")}
      </Link>
      <Suspense fallback={<FeatureSkeleton label={t("loading")} />}>
        <SettingsForm />
      </Suspense>
    </section>
  )
}
