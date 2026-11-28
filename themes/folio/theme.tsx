import {
  defineImplementation,
  type PageProps,
} from "@workspace/theme-contract/definition"
import { definition } from "./manifest"
import { Customer, FolioLayout } from "./layout"
import { Home, Category } from "./catalog"
import { Product } from "./product"
import { Cart } from "./cart"
import { Account } from "./account"
import { Checkout } from "./checkout"
import { Market } from "./preferences"
import { SignIn, SignUp } from "./identity"

type FlowId = "cart" | "checkout" | "account" | "login" | "register"

function flow(id: FlowId) {
  return function Flow({
    messages,
    slots,
  }: PageProps<typeof definition, FlowId>) {
    return (
      <section
        className="folio-flow"
        data-identity={id === "login" || id === "register"}
      >
        <h1>{messages[id]}</h1>
        {slots.form}
      </section>
    )
  }
}

export const theme = defineImplementation({
  definition,
  layouts: { folio: FolioLayout },
  pages: {
    home: Home,
    category: Category,
    product: Product,
    cart: flow("cart"),
    checkout: flow("checkout"),
    account: flow("account"),
    login: flow("login"),
    register: flow("register"),
  },
  fragments: {
    cart: { source: "customer-cart", render: Cart },
    account: { source: "customer-account", render: Account },
    checkout: { source: "customer-checkout", render: Checkout },
    preferences: { source: "market-selector", render: Market },
    customer: { source: "customer-menu", render: Customer },
    "sign-in": { source: "customer-login", render: SignIn },
    "sign-up": { source: "customer-register", render: SignUp },
  },
  fonts: {},
})
