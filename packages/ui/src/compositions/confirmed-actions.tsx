"use client"

import { useRef, useState, useTransition } from "react"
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
import { Button } from "@workspace/ui/components/button"

export function ConfirmedActions<Action extends string>({
  options,
  act,
  onSaved,
  labels,
}: {
  options: readonly {
    id: Action
    label: string
    description: string
    destructive?: boolean
  }[]
  act: (id: Action) => Promise<boolean>
  onSaved: () => void
  labels: { back: string; pending: string; saved: string; failed: string }
}) {
  const [openAction, setOpenAction] = useState<Action | null>(null)
  const [status, setStatus] = useState<"idle" | "pending" | "failed" | "saved">(
    "idle"
  )
  const [refreshing, refresh] = useTransition()
  const locked = useRef(false)
  const closing = useRef<Action | null>(null)
  const pending = status === "pending"

  async function confirm(id: Action) {
    if (openAction !== id || locked.current || refreshing) return
    locked.current = true
    setStatus("pending")
    if (!(await act(id).catch(() => false))) {
      locked.current = false
      setStatus("failed")
      return
    }
    closing.current = id
    setOpenAction(null)
  }

  if (!options.length && status !== "saved") return null
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        {options.map(({ id, label, description, destructive }) => (
          <AlertDialog
            key={id}
            open={openAction === id}
            onOpenChange={(open, details) => {
              if (locked.current || refreshing) {
                details.cancel()
                return
              }
              setStatus("idle")
              setOpenAction(open ? id : null)
            }}
            onOpenChangeComplete={(open) => {
              if (open || closing.current !== id) return
              closing.current = null
              locked.current = false
              setStatus("saved")
              refresh(onSaved)
            }}
          >
            <AlertDialogTrigger
              disabled={pending || refreshing}
              render={<Button type="button" size="sm" variant="outline" />}
            >
              {label}
            </AlertDialogTrigger>
            <AlertDialogContent aria-busy={pending}>
              <AlertDialogHeader>
                <AlertDialogTitle>{label}</AlertDialogTitle>
                <AlertDialogDescription>{description}</AlertDialogDescription>
              </AlertDialogHeader>
              {status === "failed" && <p role="alert">{labels.failed}</p>}
              <AlertDialogFooter>
                <AlertDialogCancel type="button" disabled={pending}>
                  {labels.back}
                </AlertDialogCancel>
                <AlertDialogAction
                  type="button"
                  variant={destructive ? "destructive" : "default"}
                  disabled={pending}
                  onClick={() => void confirm(id)}
                >
                  {pending ? labels.pending : label}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ))}
      </div>
      {status === "saved" && <p role="status">{labels.saved}</p>}
    </div>
  )
}
