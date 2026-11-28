import type { ReactNode } from "react"
import { ITEM_LIMITS } from "@workspace/commerce/catalog/items"
import { getLocale, getTranslations } from "@workspace/i18n/server"
import { decimalMoney, formatMoney } from "@workspace/commerce/money"
import {
  type listSubscriptionServices,
  publishedSubscriptionPlanLimit,
} from "@workspace/commerce/orders/subscriptions"
import { storefrontLocales } from "@workspace/themes/site"
import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { DrawerTrigger } from "@workspace/ui/components/drawer"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { Textarea } from "@workspace/ui/components/textarea"
import {
  ActionForm,
  type ActionFormLabels,
} from "@workspace/ui/compositions/action-form"
import { AdminDrawer } from "@/components/admin-drawer"
import { localeInfo } from "@/i18n/config"
import { updateSubscriptionPlan, updateSubscriptionService } from "./actions"

type Service = Awaited<ReturnType<typeof listSubscriptionServices>>[number]
type Plan = Service["plans"][number]
type Translator = Awaited<ReturnType<typeof getTranslations<"Subscriptions">>>

export async function SubscriptionCatalog({
  services,
  currency,
  canEdit,
}: {
  services: Service[]
  currency?: string
  canEdit: boolean
}) {
  const [t, locale] = await Promise.all([
    getTranslations("Subscriptions"),
    getLocale(),
  ])
  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{t("services")}</h2>
        {canEdit && <ServiceEditor t={t} />}
      </div>
      {canEdit && !currency && <p>{t("currencyRequired")}</p>}
      {!services.length && <p>{t("noServices")}</p>}
      {services.map((service) => (
        <section className="grid gap-4 rounded-xl border p-5" key={service._id}>
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold">{service.names[locale]}</h3>
              <p className="text-sm text-muted-foreground">
                {t("publishedCount", {
                  count: service.plans.filter((plan) => plan.published).length,
                  limit: publishedSubscriptionPlanLimit,
                })}
              </p>
            </div>
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <ServiceEditor t={t} service={service} />
                {currency && (
                  <PlanEditor t={t} service={service} currency={currency} />
                )}
              </div>
            )}
          </header>
          {service.plans.length ? (
            <ul className="divide-y">
              {service.plans.map((plan) => (
                <li
                  className="flex flex-wrap items-center justify-between gap-3 py-2"
                  key={plan.id}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <span>{plan.translations[locale]?.name}</span>
                    <Badge variant={plan.published ? "default" : "secondary"}>
                      {t(plan.published ? "published" : "draft")}
                    </Badge>
                    <span className="text-sm text-muted-foreground">
                      {formatMoney(plan.price, locale)}
                    </span>
                  </div>
                  {canEdit && currency && (
                    <PlanEditor
                      t={t}
                      service={service}
                      plan={plan}
                      currency={currency}
                    />
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t("noPlans")}</p>
          )}
        </section>
      ))}
    </section>
  )
}

function CatalogDrawer({
  children,
  title,
  variant,
  t,
}: {
  children: ReactNode
  title: string
  variant: "outline" | "default"
  t: Translator
}) {
  return (
    <AdminDrawer
      title={title}
      closeLabel={t("close")}
      trigger={
        <DrawerTrigger render={<Button variant={variant} type="button" />}>
          {title}
        </DrawerTrigger>
      }
    >
      {children}
    </AdminDrawer>
  )
}

function formLabels(
  t: Translator,
  entity: "service" | "plan"
): ActionFormLabels {
  return {
    submit: t(entity === "service" ? "saveService" : "save"),
    pending: t("saving"),
    saved: t(entity === "service" ? "serviceSaved" : "saved"),
    failed: t("failed"),
    errors: {
      limit: t("planLimit", { limit: publishedSubscriptionPlanLimit }),
    },
  }
}

function ServiceEditor({ service, t }: { service?: Service; t: Translator }) {
  const prefix = `service-${service?._id ?? "new"}`
  return (
    <CatalogDrawer
      t={t}
      title={t(service ? "editService" : "addService")}
      variant={service ? "outline" : "default"}
    >
      <ActionForm
        action={updateSubscriptionService.bind(
          null,
          service?._id ?? null,
          service?.revision ?? 0
        )}
        labels={formLabels(t, "service")}
      >
        {storefrontLocales.map((language) => (
          <div className="grid gap-2" key={language}>
            <Label htmlFor={`${prefix}-${language}`}>
              {t("serviceName")} ({localeInfo[language].label})
            </Label>
            <Input
              id={`${prefix}-${language}`}
              name={language}
              required
              maxLength={ITEM_LIMITS.name}
              defaultValue={service?.names[language]}
            />
          </div>
        ))}
      </ActionForm>
    </CatalogDrawer>
  )
}

function PlanEditor({
  service,
  plan,
  currency,
  t,
}: {
  service: Service
  plan?: Plan
  currency: string
  t: Translator
}) {
  const prefix = `plan-${service._id}-${plan?.id ?? "new"}`
  return (
    <CatalogDrawer
      t={t}
      title={t(plan ? "editPlan" : "addPlan")}
      variant="outline"
    >
      <ActionForm
        action={updateSubscriptionPlan.bind(null, {
          serviceId: service._id,
          planId: plan?.id ?? null,
          revision: service.revision,
        })}
        labels={formLabels(t, "plan")}
      >
        <Label htmlFor={`${prefix}-price`}>
          {t("price")} ({currency})
        </Label>
        <Input
          id={`${prefix}-price`}
          dir="ltr"
          inputMode="decimal"
          name="price"
          required
          defaultValue={plan ? decimalMoney(plan.price) : undefined}
        />
        {storefrontLocales.map((language) => (
          <fieldset className="grid gap-2 rounded-lg border p-3" key={language}>
            <legend>{localeInfo[language].label}</legend>
            <Label htmlFor={`${prefix}-${language}-name`}>{t("name")}</Label>
            <Input
              id={`${prefix}-${language}-name`}
              name={language + ":name"}
              required
              maxLength={ITEM_LIMITS.name}
              defaultValue={plan?.translations[language]?.name}
            />
            <Label htmlFor={`${prefix}-${language}-description`}>
              {t("description")}
            </Label>
            <Textarea
              id={`${prefix}-${language}-description`}
              name={language + ":description"}
              maxLength={ITEM_LIMITS.description}
              defaultValue={plan?.translations[language]?.description}
            />
            <Label htmlFor={`${prefix}-${language}-content`}>
              {t("content")}
            </Label>
            <Textarea
              id={`${prefix}-${language}-content`}
              name={language + ":content"}
              required
              maxLength={ITEM_LIMITS.description}
              defaultValue={plan?.translations[language]?.content}
            />
          </fieldset>
        ))}
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${prefix}-status`}
            name="status"
            value="published"
            uncheckedValue="draft"
            defaultChecked={plan?.published ?? false}
          />
          <Label htmlFor={`${prefix}-status`}>{t("publish")}</Label>
        </div>
        <p className="text-sm text-muted-foreground">{t("publishHelp")}</p>
      </ActionForm>
    </CatalogDrawer>
  )
}
