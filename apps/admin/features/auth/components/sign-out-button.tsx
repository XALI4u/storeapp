"use client"

import { useActionState } from "react"
import { useLocale } from "@workspace/i18n"
import { signOutAction } from "../actions"
import { Button } from "@workspace/ui/components/button"

export function SignOutButton({
  label,
  pendingLabel,
  errorLabel,
}: {
  label: string
  pendingLabel: string
  errorLabel: string
}) {
  const locale = useLocale()
  const [state, action, pending] = useActionState(
    signOutAction.bind(null, locale),
    null
  )
  return (
    <form action={action} className="grid gap-2" aria-busy={pending}>
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? pendingLabel : label}
      </Button>
      {!pending && state && <p role="alert">{errorLabel}</p>}
    </form>
  )
}
