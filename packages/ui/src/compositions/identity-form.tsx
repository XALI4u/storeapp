"use client"

import { useActionState, useId, useState } from "react"
import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import {
  Field,
  FieldLabel,
  FieldDescription,
  FieldGroup,
} from "@workspace/ui/components/field"

export type IdentityFormState = { error?: string; success?: boolean } | null
export type IdentityFormLabels = {
  name: string
  email: string
  identifier: string
  username: string
  usernameHint: string
  password: string
  submit: string
  pending: string
  saved: string
  errors: Record<string, string>
}

/** Shared presentation only; applications supply actions, policy and translated labels. */
export function IdentityForm({
  mode,
  action: submitAction,
  labels,
  initial,
  passwordPolicy,
}: {
  mode: "login" | "register" | "profile"
  action: (
    state: IdentityFormState,
    form: FormData
  ) => Promise<IdentityFormState>
  labels: IdentityFormLabels
  initial?: { name: string; username: string }
  passwordPolicy?: { minLength: number; maxLength: number }
}) {
  const id = useId()
  const [state, action, pending] = useActionState(submitAction, null)
  const [values, setValues] = useState({
    name: initial?.name ?? "",
    username: initial?.username ?? "",
    email: "",
    identifier: "",
    password: "",
  })
  const fields =
    mode === "login"
      ? (["identifier", "password"] as const)
      : mode === "register"
        ? (["name", "email", "username", "password"] as const)
        : (["name", "username"] as const)
  return (
    <form action={action} aria-busy={pending}>
      <FieldGroup>
        {fields.map((name) => (
          <Field key={name}>
            <FieldLabel htmlFor={`${id}-${name}`}>{labels[name]}</FieldLabel>
            <Input
              id={`${id}-${name}`}
              name={name}
              value={values[name]}
              disabled={pending}
              onChange={(event) =>
                setValues({ ...values, [name]: event.target.value })
              }
              type={
                name === "password"
                  ? "password"
                  : name === "email"
                    ? "email"
                    : "text"
              }
              autoComplete={
                name === "password"
                  ? mode === "register"
                    ? "new-password"
                    : "current-password"
                  : name === "identifier" || name === "username"
                    ? "username"
                    : name
              }
              required={name !== "username"}
              dir={name === "name" ? undefined : "ltr"}
              minLength={
                name === "password" && mode === "register"
                  ? passwordPolicy?.minLength
                  : undefined
              }
              maxLength={
                name === "password" ? passwordPolicy?.maxLength : undefined
              }
              aria-describedby={name === "username" ? `${id}-hint` : undefined}
            />
            {name === "username" && (
              <FieldDescription id={`${id}-hint`}>
                {labels.usernameHint}
              </FieldDescription>
            )}
          </Field>
        ))}
        {!pending && state?.error && (
          <p role="alert">
            {labels.errors[state.error] ?? labels.errors.unavailable}
          </p>
        )}
        {!pending && state?.success && <p role="status">{labels.saved}</p>}
        <Button type="submit" disabled={pending}>
          {pending ? labels.pending : labels.submit}
        </Button>
      </FieldGroup>
    </form>
  )
}
