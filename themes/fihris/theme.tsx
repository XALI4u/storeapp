import { defineImplementation } from "@workspace/theme-contract/definition"
import { definition } from "./manifest"
import { Market } from "./shell/preferences"
import { SignIn, SignUp, Profile } from "./flows/identity"
import { Bag } from "./flows/bag"
import { Checkout } from "./flows/checkout"
import { CustomerLink, IndexShell } from "./shell/index-shell"
import { Home, Category } from "./catalog/browse"
import { Product } from "./catalog/product"
import { formPage } from "./flows/form-page"

export const theme = defineImplementation({
  definition,
  layouts: { index: IndexShell },
  pages: {
    home: Home,
    category: Category,
    product: Product,
    login: formPage("login"),
    register: formPage("register"),
    account: formPage("account"),
    cart: formPage("cart"),
    checkout: formPage("checkout"),
  },
  fragments: {
    customer: { source: "customer-menu", render: CustomerLink },
    region: { source: "market-selector", render: Market },
    "sign-in": { source: "customer-login", render: SignIn },
    "sign-up": { source: "customer-register", render: SignUp },
    profile: { source: "customer-account", render: Profile },
    bag: { source: "customer-cart", render: Bag },
    payment: { source: "customer-checkout", render: Checkout },
  },
  fonts: {
    sans: { ar: { className: "font-sans" }, en: { className: "font-sans" } },
    serif: { ar: { className: "font-serif" }, en: { className: "font-serif" } },
  },
})
