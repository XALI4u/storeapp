"use client"

import { useActionState, useState } from "react"
import { useLocale } from "@workspace/i18n"
import { signInAction } from "../actions"
import { Button } from "@workspace/ui/components/button"
import { TextField } from "@/components/forms/text-field"
import { FieldGroup } from "@workspace/ui/components/field"

type LoginLabels = {
  email: string
  password: string
  submit: string
  pending: string
  invalid: string
  rateLimited: string
  unavailable: string
}

export function LoginForm({ labels }: { labels: LoginLabels }) {
  const locale = useLocale()
  const [state, action, pending] = useActionState(
    signInAction.bind(null, locale),
    null
  )
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")

  return (
    <form action={action} aria-busy={pending}>
      <FieldGroup>
        <TextField
          label={labels.email}
          id="login-email"
          name="identifier"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          type="text"
          autoComplete="username"
          dir="ltr"
          required
          disabled={pending}
        />
        <TextField
          label={labels.password}
          id="login-password"
          name="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          type="password"
          autoComplete="current-password"
          required
          disabled={pending}
        />
        {!pending && state && <p role="alert">{labels[state.error]}</p>}
        <Button type="submit" disabled={pending}>
          {pending ? labels.pending : labels.submit}
        </Button>
      </FieldGroup>
    </form>
  )
}
