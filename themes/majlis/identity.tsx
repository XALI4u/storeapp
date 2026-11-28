"use client"

import { Button } from "./ui/button"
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
    <form action={submit} className="majlis-auth">
      <fieldset disabled={pending}>
        {register ? (
          <>
            <label>
              {m.name}
              <input name="name" required autoComplete="name" />
            </label>
            <label>
              {m.email}
              <input name="email" type="email" required autoComplete="email" />
            </label>
            <label>
              {m.username}
              <input name="username" autoComplete="username" />
            </label>
          </>
        ) : (
          <label>
            {m.identifier}
            <input name="identifier" required autoComplete="username" />
          </label>
        )}
        <label>
          {m.password}
          <input
            type="password"
            name="password"
            required
            autoComplete={register ? "new-password" : "current-password"}
            minLength={register ? data.passwordPolicy?.minLength : undefined}
            maxLength={data.passwordPolicy?.maxLength}
          />
        </label>
        <Button type="submit">{pending ? m.pending : m[mode]}</Button>
      </fieldset>
      {result.error && (
        <p role="alert">{m[result.error] ?? m["auth-failed"]}</p>
      )}
      <PageLink
        className="majlis-link"
        pageId={register ? "login" : "register"}
        locale={locale}
      >
        {register ? m.login : m.register}
      </PageLink>
    </form>
  )
}
