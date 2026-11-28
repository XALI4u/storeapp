"use client"

import { useId, useRef, useState, useTransition, type ReactNode } from "react"
import {
  addonGateways,
  isPrimaryGateway,
  paymentGateways,
  type GatewayId,
  type PaymentMethod,
  type PaymentSettingsRecord,
} from "@workspace/payments/gateways"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { Button } from "@workspace/ui/components/button"
import { Label } from "@workspace/ui/components/label"
import { Switch } from "@workspace/ui/components/switch"
import { AdminDrawer } from "@/components/admin-drawer"
import { saveGatewaySelection } from "./actions"

type Result = Awaited<ReturnType<typeof saveGatewaySelection>>
export type GatewayLabels = Record<
  | Result
  | "close"
  | "save"
  | "saving"
  | "enable"
  | "methods"
  | "replace"
  | "removeAddons"
  | "addonHelp",
  string
>

export function PaymentEditor({
  gateway,
  record,
  name,
  trigger,
  methodNames,
  methodDetails,
  labels,
  canWrite,
  children,
}: {
  gateway: GatewayId
  record: PaymentSettingsRecord
  name: string
  trigger: string
  methodNames: Record<PaymentMethod, string>
  methodDetails?: Partial<Record<PaymentMethod, string>>
  labels: GatewayLabels
  canWrite: boolean
  children: ReactNode
}) {
  const [draft, setDraft] = useState<{
    base: PaymentSettingsRecord
    enabled: boolean
    methods: PaymentMethod[]
  } | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [pending, start] = useTransition()
  const opener = useRef<HTMLButtonElement>(null)
  const form = useId()
  const isPrimary = isPrimaryGateway(gateway)
  const methods = paymentGateways[gateway].methods
  const base = draft?.base.settings
  const previous = base?.primary ?? null
  const wasPrimary = previous?.gateway === gateway
  const addons = base?.addons ?? []
  const addonAllowed = isPrimary || Boolean(previous)
  const canSave =
    !pending &&
    result !== "conflict" &&
    !(isPrimary && !wasPrimary && !draft?.enabled)

  function open() {
    const current = record.settings?.primary
    const selected =
      current?.gateway === gateway ||
      record.settings?.addons.some((id) => id === gateway) === true
    setResult(null)
    setDraft({
      base: record,
      enabled: selected || (canWrite && (isPrimary || Boolean(current))),
      methods: current?.gateway === gateway ? current.methods : [methods[0]],
    })
  }

  function submit() {
    if (!draft || !canSave || !canWrite || !addonAllowed) return
    const primary = isPrimary
      ? draft.enabled
        ? { gateway, methods: draft.methods }
        : null
      : previous
    const nextAddons = !primary
      ? []
      : isPrimary
        ? addons
        : addonGateways.filter((id) =>
            id === gateway ? draft.enabled : addons.includes(id)
          )
    const payload = new FormData()
    payload.set("primary", primary?.gateway ?? "")
    for (const method of primary?.methods ?? [])
      payload.append("method", method)
    for (const id of nextAddons) payload.append("addon", id)
    start(async () => {
      const response = await saveGatewaySelection(
        draft.base.revision,
        payload
      ).catch(() => "failed" as const)
      setResult(response)
      if (response === "saved") setDraft(null)
    })
  }

  return (
    <>
      <Button
        type="button"
        variant={canWrite ? "default" : "outline"}
        ref={opener}
        onClick={open}
      >
        {trigger}
      </Button>
      {result === "saved" && (
        <span className="ms-2 text-sm text-muted-foreground" role="status">
          {labels.saved}
        </span>
      )}
      <AdminDrawer
        open={draft !== null}
        onOpenChange={(open, details) => {
          if (pending) details.cancel()
          else if (!open) setDraft(null)
        }}
        finalFocus={opener}
        title={name}
        closeLabel={labels.close}
        busy={pending}
        footer={
          canWrite && addonAllowed && draft ? (
            <>
              {result && result !== "saved" && (
                <Alert variant="destructive">
                  <AlertDescription>{labels[result]}</AlertDescription>
                </Alert>
              )}
              <Button type="submit" form={form} disabled={!canSave}>
                {labels[pending ? "saving" : "save"]}
              </Button>
            </>
          ) : undefined
        }
      >
        <div className="grid gap-6">
          {draft && canWrite && addonAllowed && (
            <form
              id={form}
              onSubmit={(event) => {
                event.preventDefault()
                submit()
              }}
            >
              <fieldset disabled={pending} className="grid gap-4">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor={form + "-enabled"}>{labels.enable}</Label>
                  <Switch
                    id={form + "-enabled"}
                    checked={draft.enabled}
                    onCheckedChange={(enabled) =>
                      setDraft({ ...draft, enabled })
                    }
                  />
                </div>
                {isPrimary && previous && !wasPrimary && draft.enabled && (
                  <Alert>
                    <AlertDescription>{labels.replace}</AlertDescription>
                  </Alert>
                )}
                {wasPrimary && !draft.enabled && addons.length > 0 && (
                  <Alert>
                    <AlertDescription>{labels.removeAddons}</AlertDescription>
                  </Alert>
                )}
                {draft.enabled && isPrimary && (
                  <fieldset className="grid gap-3">
                    <legend className="mb-2 font-medium">
                      {labels.methods}
                    </legend>
                    {methods.map((id) => (
                      <div
                        key={id}
                        className="flex items-center justify-between gap-3"
                      >
                        <div className="grid gap-1">
                          <Label htmlFor={form + id}>{methodNames[id]}</Label>
                          {methodDetails?.[id] && (
                            <p
                              id={form + id + "-details"}
                              className="text-sm text-muted-foreground"
                            >
                              {methodDetails[id]}
                            </p>
                          )}
                        </div>
                        <Switch
                          id={form + id}
                          checked={draft.methods.includes(id)}
                          aria-describedby={
                            methodDetails?.[id]
                              ? form + id + "-details"
                              : undefined
                          }
                          onCheckedChange={(enabled) =>
                            setDraft({
                              ...draft,
                              methods: enabled
                                ? [...draft.methods, id]
                                : draft.methods.filter(
                                    (method) => method !== id
                                  ),
                            })
                          }
                        />
                      </div>
                    ))}
                  </fieldset>
                )}
              </fieldset>
            </form>
          )}
          {canWrite && !addonAllowed && (
            <Alert>
              <AlertDescription>{labels.addonHelp}</AlertDescription>
            </Alert>
          )}
          {children}
        </div>
      </AdminDrawer>
    </>
  )
}
