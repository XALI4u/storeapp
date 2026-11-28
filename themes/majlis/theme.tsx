import {
  defineImplementation,
  type PageProps,
} from "@workspace/theme-contract/definition"
import { definition } from "./manifest"
import { MajlisLayout, MemberLink, plansAnchor } from "./layout"
import { MemberArea } from "./member-area"
import { Plans } from "./plans"
import { SignIn, SignUp } from "./identity"

type Majlis = typeof definition

function Home({ messages: m, slots }: PageProps<Majlis, "home">) {
  return (
    <div className="majlis-spread">
      <section className="majlis-hero">
        <div className="majlis-arch" aria-hidden="true" />
        <h1>{m.membership}</h1>
        <p>{m.intro}</p>
        <a href={`#${plansAnchor}`} className="majlis-link">
          {m.plans}
        </a>
      </section>
      <section id={plansAnchor} className="majlis-listing" aria-label={m.plans}>
        {slots.offer}
      </section>
    </div>
  )
}

function Checkout({ messages: m, slots }: PageProps<Majlis, "checkout">) {
  return (
    <section className="majlis-interior">
      <h1>{m.checkout}</h1>
      {slots.offer}
    </section>
  )
}

type IdentityPage = "account" | "login" | "register"
function identity(id: IdentityPage) {
  return function Identity({
    messages,
    slots,
  }: PageProps<Majlis, IdentityPage>) {
    return (
      <section className="majlis-interior" data-credentials={id !== "account"}>
        <h1>{messages[id]}</h1>
        {slots.content}
      </section>
    )
  }
}

export const theme = defineImplementation({
  definition,
  layouts: { majlis: MajlisLayout },
  pages: {
    home: Home,
    checkout: Checkout,
    account: identity("account"),
    login: identity("login"),
    register: identity("register"),
  },
  fragments: {
    customer: { source: "customer-menu", render: MemberLink },
    "member-area": { source: "customer-account", render: MemberArea },
    plans: { source: "subscription-checkout", render: Plans },
    "sign-in": { source: "customer-login", render: SignIn },
    "sign-up": { source: "customer-register", render: SignUp },
  },
  fonts: {},
})
