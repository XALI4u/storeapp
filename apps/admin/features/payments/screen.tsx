import { headers } from "next/headers"
import { CAPABILITIES } from "@workspace/auth/access"
import { connectDatabase } from "@workspace/database/server"
import { getTranslations } from "@workspace/i18n/server"
import {
  addonGateways,
  gatewayIds,
  paymentGateways,
  primaryGateways,
  type PaymentMethod,
} from "@workspace/payments/gateways"
import { readPaymentSettings } from "@workspace/payments/settings"
import { readStripeConnection } from "@workspace/payments/stripe-connection"
import { providerFields, providerConnectionStatus } from "@workspace/payments/provider-connections"
import { Badge } from "@workspace/ui/components/badge"
import { buttonVariants } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { getAdminAuth } from "@/features/auth/server"
import { getAuthConfig } from "@/server/auth-config"
import { PaymentEditor, type GatewayLabels } from "./editor"
import { StripeConnectionForm } from "./stripe-connection-form"
import { ProviderConnectionForm } from "@/components/provider-connection-form"
import { connectPaymentProvider } from "./actions"

export async function PaymentSettingsScreen() {
  const auth = getAdminAuth()
  const request = await headers()
  if (
    (await auth.getAccess(request, [CAPABILITIES.paymentsRead])).status !==
    "authorized"
  )
    return <AccessDenied />

  const { db } = await connectDatabase(getAuthConfig().database)
  const [record, access, t, stripeConnection, moyasar, tabby, tamara] = await Promise.all([
    readPaymentSettings(db),
    auth.getAccess(request, [CAPABILITIES.paymentsWrite]),
    getTranslations("PaymentSettings"),
    readStripeConnection(db),
    providerConnectionStatus(db, "moyasar"),
    providerConnectionStatus(db, "tabby"),
    providerConnectionStatus(db, "tamara"),
  ])
  const connections = { moyasar, tabby, tamara }
  const allMethods = new Set(
    gatewayIds.flatMap((id) => [...paymentGateways[id].methods])
  )
  const methodNames = Object.fromEntries(
    [...allMethods].map((id) => [id, t(`methodNames.${id}`)])
  ) as Record<PaymentMethod, string>
  const keys = [
    "close",
    "save",
    "saving",
    "enable",
    "methods",
    "replace",
    "removeAddons",
    "addonHelp",
    "saved",
    "failed",
    "conflict",
    "invalid",
    "forbidden",
    "primaryRequired",
    "methodRequired",
  ] as const
  const labels = Object.fromEntries(
    keys.map((key) => [key, t(key)])
  ) as GatewayLabels
  const walletDetails = {
    stcPay: t("stcPayRequirements"),
    applePay: t("applePayRequirements"),
  }
  const primary = record.settings?.primary
  const addons = record.settings?.addons ?? []
  const groups = [
    { heading: t("primary"), gateways: primaryGateways },
    { heading: t("addons"), gateways: addonGateways },
  ]

  return (
    <div className="grid gap-6">
      <p className="text-sm text-muted-foreground">{t("policy")}</p>
      {groups.map(({ heading, gateways }) => (
        <section key={heading} className="grid gap-3">
          <h2 className="font-semibold">{heading}</h2>
          <ul className="grid gap-4 md:grid-cols-2">
            {gateways.map((id) => {
              const gateway = paymentGateways[id]
              const name = t(`providers.${id}.name`)
              const selected =
                primary?.gateway === id || addons.some((addon) => addon === id)
              const displayedMethods =
                selected && primary?.gateway === id
                  ? primary.methods
                  : gateway.methods
              const canWrite = access.status === "authorized"
              return (
                <li key={id}>
                  <Card className="h-full">
                    <CardHeader>
                      <CardTitle>{name}</CardTitle>
                      <div className="flex flex-wrap gap-2">
                        {selected && <Badge>{t("selected")}</Badge>}
                        <Badge variant="secondary">
                          {t(
                            "sandboxIntegration"
                          )}
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <p className="mb-3 text-sm text-muted-foreground">
                        {t(`providers.${id}.summary`)}
                      </p>
                      <ul
                        className="flex flex-wrap gap-2"
                        aria-label={t(
                          selected && primary?.gateway === id
                            ? "methods"
                            : "providerMethods"
                        )}
                      >
                        {displayedMethods.map((method) => (
                          <li key={method}>
                            <Badge variant="outline">
                              {methodNames[method]}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    </CardContent>
                    <CardFooter className="mt-auto">
                      <PaymentEditor
                        gateway={id}
                        record={record}
                        name={name}
                        canWrite={canWrite}
                        trigger={t(
                          !canWrite || (gateway.role === "addon" && !primary)
                            ? "viewDetails"
                            : selected
                              ? "manageGateway"
                              : gateway.role === "primary"
                                ? "chooseGateway"
                                : "addGateway"
                        )}
                        methodNames={methodNames}
                        methodDetails={
                          id === "moyasar" ? walletDetails : undefined
                        }
                        labels={labels}
                      >
                        <div className="grid gap-3 text-sm">
                          <h3 className="font-semibold">
                            {t("providerMethods")}
                          </h3>
                          <p>
                            {gateway.methods
                              .map((method) => methodNames[method])
                              .join(" · ")}
                          </p>
                          <p className="text-muted-foreground">
                            {t(`providers.${id}.features`)}
                          </p>
                          <p className="text-muted-foreground">
                            {t(`providers.${id}.availability`)}
                          </p>
                          <div>
                            <a
                              href={gateway.documentation}
                              target="_blank"
                              rel="noreferrer"
                              className={buttonVariants({ variant: "outline" })}
                            >
                              {t("documentation")}
                            </a>
                          </div>
                          {id === "stripe" && (
                            <StripeConnectionForm
                              connection={stripeConnection}
                              canWrite={canWrite}
                            />
                          )}
                          {id !== "stripe" && (
                            <ProviderConnectionForm
                              provider={id}
                              fields={providerFields[id]}
                              connection={connections[id]}
                              canWrite={canWrite}
                              available={process.env.NODE_ENV === "development" && Boolean(process.env.PAYMENT_ADMIN_PRIVATE_KEY)}
                              action={connectPaymentProvider.bind(null, id, connections[id]?.revision ?? 0)}
                            />
                          )}
                        </div>
                      </PaymentEditor>
                    </CardFooter>
                  </Card>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
