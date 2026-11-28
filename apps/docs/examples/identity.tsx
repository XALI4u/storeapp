"use client"

import { useActionState } from "react"
import type {
  FragmentProps,
  IdentityResult,
  RequestSlot,
} from "@workspace/theme-contract/definition"

//#region login-slot
export const signInSlot = {
  source: "customer-login",
  params: {},
  renderer: "sign-in",
} as const satisfies RequestSlot

//#endregion

//#region register-slot
export const signUpSlot = {
  source: "customer-register",
  params: {},
  renderer: "sign-up",
} as const satisfies RequestSlot

//#endregion

//#region login
export function SignIn({
  actions,
  data,
  messages,
}: FragmentProps<"customer-login">) {
  const [result, submit, pending] = useActionState(
    actions.authenticate,
    {} satisfies IdentityResult
  )
  return (
    <form action={submit}>
      <label>
        {messages.identifier}
        <input name="identifier" autoComplete="username" required />
      </label>
      <label>
        {messages.password}
        <input
          type="password"
          name="password"
          autoComplete="current-password"
          maxLength={data.passwordPolicy?.maxLength}
          required
        />
      </label>
      <button disabled={pending}>
        {pending ? messages.busy : messages.login}
      </button>
      {result.error && (
        <p role="alert">{messages[result.error] ?? messages.failure}</p>
      )}
    </form>
  )
}
//#endregion

//#region register
export function SignUp({
  actions,
  data,
  messages,
}: FragmentProps<"customer-register">) {
  const [result, submit, pending] = useActionState(
    actions.authenticate,
    {} satisfies IdentityResult
  )
  return (
    <form action={submit}>
      <label>
        {messages.name}
        <input name="name" autoComplete="name" required />
      </label>
      <label>
        {messages.email}
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        {messages.username}
        <input name="username" autoComplete="username" />
      </label>
      <label>
        {messages.password}
        <input
          type="password"
          name="password"
          autoComplete="new-password"
          minLength={data.passwordPolicy?.minLength}
          maxLength={data.passwordPolicy?.maxLength}
          required
        />
      </label>
      <button disabled={pending}>
        {pending ? messages.busy : messages.register}
      </button>
      {result.error && (
        <p role="alert">{messages[result.error] ?? messages.failure}</p>
      )}
    </form>
  )
}
//#endregion

//#region identity-fragments
export const identityFragments = {
  "sign-in": { source: "customer-login", render: SignIn },
  "sign-up": { source: "customer-register", render: SignUp },
} as const

//#endregion

//#region account
export function Profile({
  data,
  actions,
  messages,
}: FragmentProps<"customer-account">) {
  const [result, submit, pending] = useActionState(
    actions.saveProfile,
    {} satisfies IdentityResult
  )
  return (
    <form action={submit}>
      <label>
        {messages.name}
        <input name="name" defaultValue={data.name} required />
      </label>
      <label>
        {messages.username}
        <input name="username" defaultValue={data.username ?? ""} />
      </label>
      <button disabled={pending}>{messages.save}</button>
      {result.error && (
        <p role="alert">{messages[result.error] ?? messages.failure}</p>
      )}
      {result.success && <p role="status">{messages.saved}</p>}
    </form>
  )
}
//#endregion

//#region downloads
export function Downloads({
  data,
  messages,
}: FragmentProps<"customer-account">) {
  if (!data.downloads?.items.length) return null
  return (
    <section>
      <h2>{messages.downloads}</h2>
      <ul>
        {data.downloads.items.map((file) => (
          <li key={file.href}>
            <a href={file.href}>{file.title}</a>
          </li>
        ))}
      </ul>
      {data.downloads.next && (
        <a href={data.downloads.next.href}>{data.downloads.next.label}</a>
      )}
    </section>
  )
}
//#endregion
