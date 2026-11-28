"use client"

import { useEffect, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { useFormatter, useTranslations } from "@workspace/i18n"
import { shipmentIsFinal } from "@workspace/shipping/tracking"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { Badge } from "@workspace/ui/components/badge"
import { Button, buttonVariants } from "@workspace/ui/components/button"
import { retryShipmentRequest } from "./shipment-actions"
import { ShipmentControls, type ShipmentLabels } from "./shipment-controls"
import type { ShipmentView } from "./shipment-view"

export function ShipmentTracking({
  id,
  initial: shipment,
  configured,
  realtime,
  manage,
  labelHref,
}: {
  id: string
  initial: ShipmentView | null
  configured: boolean
  realtime: boolean
  manage?: {
    originCountry: string
    destinationCountry: string
  }
  labelHref: string
}) {
  const t = useTranslations("OrderShipment")
  const labels: ShipmentLabels = {
    senderName: t("senderName"),
    senderPhone: t("senderPhone"),
    recipientName: t("recipientName"),
    recipientPhone: t("recipientPhone"),
    pickupCode: t("pickupCode"),
    packed: t("packed"),
    create: t("create"),
    close: t("close"),
    working: t("working"),
    saved: t("saved"),
    failed: t("failed"),
    sync: t("sync"),
    cancel: t("cancel"),
    cancelTitle: t("cancelTitle"),
    cancelDescription: t("cancelDescription"),
    back: t("back"),
    correctRecipient: t("correctRecipient"),
    rejectionConfirmed: t("rejectionConfirmed"),
    saudiMobileHint: t("saudiMobileHint"),
    internationalMobileHint: t("internationalMobileHint"),
  }
  const format = useFormatter()
  const router = useRouter()
  const [failed, setFailed] = useState(false)
  const [retryFailed, setRetryFailed] = useState(false)
  const [retrying, retry] = useTransition()
  const active =
    realtime &&
    !!shipment &&
    (shipment.requestState === "queued" ||
      (!!shipment.state &&
        (!shipmentIsFinal(shipment.state) ||
          (shipment.state !== "cancelled" && !shipment.hasLabel))))

  useEffect(() => {
    if (!active) return
    const events = new EventSource("/api/orders/" + encodeURIComponent(id) + "/shipment-events")
    events.onopen = () => {
      setFailed(false)
      router.refresh()
    }
    events.onerror = () => setFailed(true)
    events.addEventListener("unavailable", () => {
      setFailed(true)
      events.close()
    })
    events.addEventListener("shipment", () => router.refresh())
    return () => events.close()
  }, [active, id, router])

  return (
    <>
      {shipment?.state && (
        <div role="status">
          <Badge variant="secondary">{t(`states.${shipment.state}`)}</Badge>
        </div>
      )}
      {shipment?.requestState === "queued" && (
        <p role="status">{t("requestQueued")}</p>
      )}
      {shipment?.requestState === "queued" && manage && realtime && (
        <div>
          <Button
            type="button"
            variant="outline"
            disabled={retrying}
            onClick={() => retry(async () => {
              setRetryFailed(!(await retryShipmentRequest(id).catch(() => false)))
            })}
          >
            {t(retrying ? "working" : "retryRequest")}
          </Button>
          {retryFailed && <p role="alert">{t("failed")}</p>}
        </div>
      )}
      {shipment?.requestState === "failed" && (
        <Alert variant="destructive">
          <AlertDescription>{t("requestRejected")}</AlertDescription>
        </Alert>
      )}
      {shipment?.error && (
        <Alert variant="destructive">
          <AlertDescription>
            <p>{t("otoRejection", { code: shipment.error.code })}</p>
            {shipment.error.message && (
              <p>
                <bdi>{shipment.error.message}</bdi>
              </p>
            )}
          </AlertDescription>
        </Alert>
      )}
      {shipment?.registeredWithoutShipment && (
        <Alert>
          <AlertDescription>
            {t(
              shipment.accepted
                ? "otoOrderWithoutShipment"
                : "otoRequestUnconfirmed"
            )}
            {shipment.otoOrderId && (
              <p>
                {t("otoOrderId")} <bdi>{shipment.otoOrderId}</bdi>
              </p>
            )}
            <a
              href="https://support.tryoto.com/shipment-error-logs"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              {t("otoErrorLogs")}
            </a>
          </AlertDescription>
        </Alert>
      )}
      {shipment?.checkedAt && (
        <p className="text-sm text-muted-foreground">
          {t("checkedAt")}{" "}
          <time dateTime={shipment.checkedAt}>
            {format.dateTime(new Date(shipment.checkedAt), {
              dateStyle: "medium",
              timeStyle: "medium",
            })}
          </time>
        </p>
      )}
      {shipment?.tracking && (
        <p>
          {t("tracking")}{" "}
          <bdi className="font-medium break-all">{shipment.tracking}</bdi>
        </p>
      )}
      {configured && shipment?.hasLabel && (
        <div>
          <a
            href={labelHref}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: "outline" })}
          >
            {t("label")}
          </a>
        </div>
      )}
      {active && failed && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("trackingUnavailable")}
        </p>
      )}
      {configured && !realtime && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("triggerUnavailable")}
        </p>
      )}
      {manage && realtime && shipment?.requestState !== "queued" && (
        <ShipmentControls
          id={id}
          state={shipment?.state ?? undefined}
          canCorrectRecipient={shipment?.canCorrectRecipient ?? false}
          labels={labels}
          {...manage}
        />
      )}
    </>
  )
}
