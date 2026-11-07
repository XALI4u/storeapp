import type { PageProps } from "@workspace/theme-contract/definition"
import type { definition } from "../manifest"

function identityPage(id: "login" | "register" | "account") {
  return function IdentityPage({
    messages,
    slots,
  }: PageProps<typeof definition, typeof id>) {
    return (
      <section className="grid w-full max-w-xl gap-8 border-s-4 border-[var(--theme-accent)] ps-6">
        <h1 className="text-3xl font-semibold">{messages[id]}</h1>
        {slots.form}
      </section>
    )
  }
}
export const Login = identityPage("login")
export const Register = identityPage("register")
export const Account = identityPage("account")
