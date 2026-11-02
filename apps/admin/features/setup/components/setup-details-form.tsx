"use client"
import { useState, useTransition, type FormEvent } from "react"
import { Button } from "@workspace/ui/components/button"
import { completeSetup } from "../actions"
import type { SetupView } from "../contracts"
import { SetupFields } from "./setup-fields"

export function SetupDetailsForm({
  onComplete,
  ...view
}: Omit<SetupView, "status"> & {
  onComplete: (presentationPending: boolean) => void
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  function finish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    startTransition(async () => {
      setError(null)
      try {
        const result = await completeSetup(data)
        if (result.ok) onComplete(result.presentationPending)
        else
          setError(
            view.labels.errors[result.code] ?? view.labels.errors.UNAVAILABLE
          )
      } catch {
        setError(view.labels.errors.UNAVAILABLE)
      }
    })
  }
  return (
    <form onSubmit={finish} aria-busy={pending} className="grid gap-6">
      <SetupFields {...view} pending={pending} />
      <Button type="submit" disabled={pending}>
        {pending ? view.labels.pending : view.labels.complete}
      </Button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}
