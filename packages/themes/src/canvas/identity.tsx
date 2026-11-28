"use client"

import { Button } from "./ui/button"
import { Field, Input } from "./ui/field"
import { useActionState } from "react"
import type {
  FragmentProps,
  IdentityResult,
} from "@workspace/theme-contract/definition"
import { PageLink } from "./page-link"
import type { definition } from "./manifest"

type SignInProps = FragmentProps<"customer-login", typeof definition>
type SignUpProps = FragmentProps<"customer-register", typeof definition>

export function SignIn(props: SignInProps) {
  return <Credentials {...props} mode="login" />
}

export function SignUp(props: SignUpProps) {
  return <Credentials {...props} mode="register" />
}

function Credentials({
  actions,
  data,
  locale,
  messages: m,
  mode,
}: (SignInProps | SignUpProps) & { mode: "login" | "register" }) {
  const [result, submit, pending] = useActionState(
    actions.authenticate,
    {} satisfies IdentityResult
  )
  const register = mode === "register"
  return (
    <form action={submit} className="grid gap-4">
      <fieldset className="grid min-w-0 gap-4" disabled={pending}>
        {register ? (
          <>
            <Field>
              {m.name}
              <Input name="name" required autoComplete="name" />
            </Field>
            <Field>
              {m.email}
              <Input name="email" type="email" required autoComplete="email" />
            </Field>
            <Field>
              {m.username}
              <Input name="username" autoComplete="username" />
            </Field>
          </>
        ) : (
          <Field>
            {m.identifier}
            <Input name="identifier" required autoComplete="username" />
          </Field>
        )}
        <Field>
          {m.password}
          <Input
            type="password"
            name="password"
            required
            autoComplete={register ? "new-password" : "current-password"}
            minLength={register ? data.passwordPolicy?.minLength : undefined}
            maxLength={data.passwordPolicy?.maxLength}
          />
        </Field>
        <Button className="w-fit" type="submit">
          {pending ? m.pending : m[mode]}
        </Button>
      </fieldset>
      {result.error && <p role="alert">{m[result.error] ?? m.failed}</p>}
      <PageLink
        className="underline underline-offset-4"
        pageId={register ? "login" : "register"}
        locale={locale}
      >
        {register ? m.login : m.register}
      </PageLink>
    </form>
  )
}
