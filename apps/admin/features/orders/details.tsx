import { headers } from "next/headers"
import { notFound } from "next/navigation"
import { NextIntlClientProvider } from "@workspace/i18n"
import { getLocale, getMessages, getTranslations } from "@workspace/i18n/server"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { shipmentTriggerConfigured } from "@workspace/commerce-jobs/shipment-runs"
import { connectDatabase } from "@workspace/database/server"
import { formatMoney } from "@workspace/commerce/money"
import { readMerchantOrder } from "@workspace/commerce/orders/server"
import { providerConnectionStatus } from "@workspace/shipping/connections"
import { readSandboxShipmentProgress } from "@workspace/shipping/dispatch"
import { readShippingSettings } from "@workspace/shipping/settings"
import { Badge } from "@workspace/ui/components/badge"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { Link, getPathname } from "@/i18n/navigation"
import { routes } from "@/config/routes"
import { getAdminAuth } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { getAuthConfig } from "@/server/auth-config"
import { sandboxShipmentEnvironment } from "./shipment-server"
import { ShipmentTracking } from "./shipment-tracking"
import { shipmentView } from "./shipment-view"

export async function OrderDetails({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const request = await headers()
  const auth = getAdminAuth()
  if ((await auth.getAccess(request, [C.ordersRead])).status !== "authorized")
    return <AccessDenied />
  const { id } = await params
  const config = getAuthConfig().database
  const { db } = await connectDatabase(config)
  const [order, t, orders, locale, messages] = await Promise.all([
    readMerchantOrder(db, id),
    getTranslations("OrderShipment"),
    getTranslations("Orders"),
    getLocale(),
    getMessages(),
  ])
  if (!order) notFound()
  const { shipping, total, lines } = order.snapshot
  const eligible =
    order.status === "paid" &&
    order.snapshot.adjustments === "sandbox" &&
    shipping?.provider === "oto" &&
    shipping.address &&
    shipping.origin &&
    shipping.parcel
  const [shipmentProgress, settings, access, connection] = eligible
    ? await Promise.all([
        readSandboxShipmentProgress(db, id),
        readShippingSettings(db),
        auth.getAccess(request, [C.shippingWrite]),
        providerConnectionStatus(db, "oto"),
      ])
    : [null, null, null, null]
  const shipment = shipmentProgress?.shipment ?? null
  const shipmentRequest = shipmentProgress?.request ?? null
  const oto = settings?.settings?.providers?.oto
  const configured =
    sandboxShipmentEnvironment(config.uri) &&
    !!oto &&
    !!process.env.SHIPPING_VAULT_KEYS && !!connection &&
    (!!shipment || oto.enabled)
  const canManage = configured && access?.status === "authorized"
  return (
    <div className="grid min-w-0 gap-5">
      <div className="grid gap-2">
        <Link href={routes.orders} className="w-fit text-sm underline">
          {orders("title")}
        </Link>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <bdi className="text-sm break-all">
            {order.paymentReference ?? order._id}
          </bdi>
          <Badge>{orders(`states.${order.status}`)}</Badge>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("items")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2">
              {lines.map((line) => (
                <li
                  key={line.offerId}
                  className="flex flex-wrap justify-between gap-2"
                >
                  <span>
                    {line.name} × {line.quantity}
                  </span>
                  <bdi>{formatMoney(line.unitPrice, locale)}</bdi>
                </li>
              ))}
            </ul>
            <p className="mt-4 font-medium">
              {orders("totalColumn")} <bdi>{formatMoney(total, locale)}</bdi>
            </p>
          </CardContent>
        </Card>
        {shipping && (
          <Card>
            <CardHeader>
              <CardTitle>{t("shipping")}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              <div className="flex flex-wrap gap-2">
                <span>
                  {shipping.serviceName ??
                    shipping.carrier ??
                    shipping.provider}
                </span>
                <bdi>{formatMoney(shipping.amount, locale)}</bdi>
              </div>
              {shipping.address && (
                <p className="text-sm text-muted-foreground">
                  {[
                    shipping.address.street,
                    shipping.address.city,
                    shipping.address.postalCode,
                  ].join(" · ")}
                </p>
              )}
              {shipping.parcel && (
                <p className="text-sm text-muted-foreground">
                  {t("parcel", {
                    count: shipping.parcel.count,
                    weight: shipping.parcel.actualWeightGrams,
                    length: shipping.parcel.lengthMm,
                    width: shipping.parcel.widthMm,
                    height: shipping.parcel.heightMm,
                  })}
                </p>
              )}
              {eligible && !configured && (
                <p className="text-sm text-muted-foreground">
                  {t("unconfigured")}
                </p>
              )}
              {!eligible && (
                <p className="text-sm text-muted-foreground">
                  {t("unavailable")}
                </p>
              )}
              {(shipment || shipmentRequest || canManage) && (
                <NextIntlClientProvider
                  messages={{ OrderShipment: messages.OrderShipment }}
                >
                  <ShipmentTracking
                    id={id}
                    initial={shipmentView(shipment, shipmentRequest)}
                    configured={configured}
                    realtime={configured && shipmentTriggerConfigured()}
                    labelHref={getPathname({
                      locale,
                      href: routes.orders + "/" + id + "/label",
                    })}
                    manage={
                      canManage && shipping.origin && shipping.address
                        ? {
                            originCountry: shipping.origin.country,
                            destinationCountry: shipping.address.country,
                          }
                        : undefined
                    }
                  />
                </NextIntlClientProvider>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
