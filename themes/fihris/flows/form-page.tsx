import type { PageProps } from "@workspace/theme-contract/definition"
import type { definition } from "../manifest"

type FormPage = "login" | "register" | "account" | "cart" | "checkout"

export function formPage(id: FormPage) {
  return function FormPageView({
    messages,
    slots,
  }: PageProps<typeof definition, FormPage>) {
    return (
      <section
        className={
          id === "login" || id === "register"
            ? "fihris-flow fihris-auth-flow"
            : "fihris-flow"
        }
      >
        <div className="fihris-flow-heading">
          <h1 className="fihris-title">{messages[id]}</h1>
        </div>
        {slots.form}
      </section>
    )
  }
}
