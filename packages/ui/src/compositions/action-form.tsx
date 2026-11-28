"use client"
import { useActionState, type ReactNode } from "react"
import { Button } from "@workspace/ui/components/button"
export type ActionFormState = {
  error?: string
  success?: boolean
  secret?: string
} | null
export type ActionFormLabels = {
  submit: string
  pending: string
  saved: string
  failed: string
  errors?: Readonly<Record<string, string>>
  secret?: string
}
export function ActionForm({
  action: handler,
  labels,
  children,
}: {
  action: (state: ActionFormState, form: FormData) => Promise<ActionFormState>
  labels: ActionFormLabels
  children?: ReactNode
}) {
  const [state, action, pending] = useActionState(handler, null)
  return (
    <form action={action} aria-busy={pending} className="grid gap-3">
      <fieldset disabled={pending} className="grid gap-3">
        {children}
        <div>
          <Button type="submit" disabled={pending}>
            {pending ? labels.pending : labels.submit}
          </Button>
        </div>
      </fieldset>
      {!pending && state?.error && (
        <p role="alert">{labels.errors?.[state.error] ?? labels.failed}</p>
      )}
      {!pending && state?.success && <p role="status">{labels.saved}</p>}
      {state?.secret && (
        <div className="grid gap-2">
          <p>{labels.secret}</p>
          <pre
            dir="ltr"
            className="overflow-x-auto rounded border p-3 break-all whitespace-pre-wrap"
            aria-label={labels.secret}
          >
            {state.secret}
          </pre>
        </div>
      )}
    </form>
  )
}
