"use client"

import { useActionState, useEffect, useRef } from "react"
import { Button } from "@workspace/ui/components/button"

export function PaymentReturnForm({
  verify,
  labels,
}: {
  verify: (previous: string) => Promise<string>
  labels: {
    checking: string
    delayed: string
    expired: string
    missing: string
    retry: string
  }
}) {
  const [state, action, pending] = useActionState(verify, "checking")
  const form = useRef<HTMLFormElement>(null)
  const submitted = useRef(false)
  useEffect(() => {
    if (submitted.current) return
    submitted.current = true
    form.current?.requestSubmit()
  }, [])
  const terminal = state === "missing" || state === "expired"
  return (
    <form
      ref={form}
      action={action}
      aria-busy={pending}
      className="grid justify-items-start gap-4 rounded-xl border bg-card p-5 text-card-foreground sm:p-6"
    >
      <p role="status">
        {pending || state === "checking"
          ? labels.checking
          : terminal
            ? labels[state]
            : labels.delayed}
      </p>
      {!terminal && !pending && state !== "checking" && (
        <Button type="submit" variant="outline" disabled={pending}>
          {labels.retry}
        </Button>
      )}
    </form>
  )
}
