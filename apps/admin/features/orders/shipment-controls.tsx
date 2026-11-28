"use client"

import { useState, useTransition } from "react"
import { normalizeOtoMobile } from "@workspace/shipping/oto-mobile"
import {
  shipmentIsFinal,
  type ShipmentState,
} from "@workspace/shipping/tracking"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { Button } from "@workspace/ui/components/button"
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { ActionForm } from "@workspace/ui/compositions/action-form"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@workspace/ui/components/alert-dialog"
import { ShippingEditor } from "@/features/shipping/editor"
import {
  correctShipmentRecipient,
  createShipment,
  manageShipment,
} from "./shipment-actions"

const contactFields = [
  "senderName",
  "senderPhone",
  "recipientName",
  "recipientPhone",
  "pickupCode",
] as const
export type ShipmentLabels = Record<
  | (typeof contactFields)[number]
  | "create"
  | "close"
  | "packed"
  | "working"
  | "saved"
  | "failed"
  | "sync"
  | "cancel"
  | "cancelTitle"
  | "cancelDescription"
  | "back"
  | "correctRecipient"
  | "saudiMobileHint"
  | "internationalMobileHint"
  | "rejectionConfirmed",
  string
>

function MobileInput({
  field,
  label,
  country,
  labels,
}: {
  field: string
  label: string
  country: string
  labels: ShipmentLabels
}) {
  const hint =
    country === "SA" ? labels.saudiMobileHint : labels.internationalMobileHint
  return (
    <Field>
      <FieldLabel htmlFor={field}>{label}</FieldLabel>
      <Input
        id={field}
        name={field}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        dir="ltr"
        maxLength={20}
        required
        aria-describedby={field + "-hint"}
        onInput={(event) => {
          const input = event.currentTarget
          input.setCustomValidity(
            !input.value || normalizeOtoMobile(input.value, country) ? "" : hint
          )
        }}
      />
      <FieldDescription id={field + "-hint"}>{hint}</FieldDescription>
    </Field>
  )
}

export function ShipmentControls({
  id,
  state,
  labels,
  canCorrectRecipient,
  originCountry,
  destinationCountry,
}: {
  id: string
  state: ShipmentState | undefined
  labels: ShipmentLabels
  canCorrectRecipient: boolean
  originCountry: string
  destinationCountry: string
}) {
  const [pending, start] = useTransition()
  const [failed, setFailed] = useState(false)
  const [confirm, setConfirm] = useState(false)

  function run(operation: "sync" | "cancel") {
    if (pending) return
    setFailed(false)
    start(async () => {
      try {
        setFailed(!(await manageShipment(id, operation)))
      } catch {
        setFailed(true)
      } finally {
        setConfirm(false)
      }
    })
  }

  if (!state)
    return (
      <ShippingEditor
        title={labels.create}
        edit={labels.create}
        close={labels.close}
      >
        <ActionForm
          action={createShipment.bind(null, id)}
          labels={{
            submit: labels.create,
            pending: labels.working,
            saved: labels.saved,
            failed: labels.failed,
          }}
        >
          {contactFields.map((field) =>
            field === "senderPhone" || field === "recipientPhone" ? (
              <MobileInput
                key={field}
                field={field}
                label={labels[field]}
                labels={labels}
                country={
                  field === "senderPhone" ? originCountry : destinationCountry
                }
              />
            ) : (
              <Field key={field}>
                <FieldLabel htmlFor={field}>{labels[field]}</FieldLabel>
                <Input
                  id={field}
                  name={field}
                  required={field !== "pickupCode"}
                />
              </Field>
            )
          )}
          <Field orientation="horizontal">
            <Checkbox required id="packed" name="packed" />
            <FieldLabel htmlFor="packed">{labels.packed}</FieldLabel>
          </Field>
        </ActionForm>
      </ShippingEditor>
    )
  if (shipmentIsFinal(state)) return null
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => run("sync")}
        >
          {pending ? labels.working : labels.sync}
        </Button>
        {canCorrectRecipient && (
          <ShippingEditor
            title={labels.correctRecipient}
            edit={labels.correctRecipient}
            close={labels.close}
          >
            <ActionForm
              action={correctShipmentRecipient.bind(null, id)}
              labels={{
                submit: labels.correctRecipient,
                pending: labels.working,
                saved: labels.saved,
                failed: labels.failed,
              }}
            >
              <Field>
                <FieldLabel htmlFor="correctedName">
                  {labels.recipientName}
                </FieldLabel>
                <Input id="correctedName" name="correctedName" required />
              </Field>
              <MobileInput
                field="correctedPhone"
                label={labels.recipientPhone}
                labels={labels}
                country={destinationCountry}
              />
              <Field orientation="horizontal">
                <Checkbox
                  required
                  id="rejectionConfirmed"
                  name="rejectionConfirmed"
                  value="on"
                />
                <FieldLabel htmlFor="rejectionConfirmed">
                  {labels.rejectionConfirmed}
                </FieldLabel>
              </Field>
            </ActionForm>
          </ShippingEditor>
        )}
        {state === "created" && (
          <AlertDialog
            open={confirm}
            onOpenChange={(open) => {
              if (!pending) setConfirm(open)
            }}
          >
            <AlertDialogTrigger
              render={
                <Button type="button" variant="outline" disabled={pending} />
              }
            >
              {labels.cancel}
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{labels.cancelTitle}</AlertDialogTitle>
                <AlertDialogDescription>
                  {labels.cancelDescription}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={pending}>
                  {labels.back}
                </AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  disabled={pending}
                  onClick={() => run("cancel")}
                >
                  {pending ? labels.working : labels.cancel}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
      {failed && (
        <Alert variant="destructive">
          <AlertDescription>{labels.failed}</AlertDescription>
        </Alert>
      )}
    </div>
  )
}
