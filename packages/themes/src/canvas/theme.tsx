import { buttonStyles } from "./ui/button"
import {
  defineImplementation,
  type PageProps,
} from "@workspace/theme-contract/definition"
import { PageLink } from "./page-link"
import { CatalogSection } from "./catalog-section"
import { definition } from "./manifest"
import { sections } from "./presentation"
import { Product } from "./products"
import { Account } from "./account"
import { Cart } from "./cart"
import { Checkout } from "./checkout"
import { SignIn, SignUp } from "./identity"
import { Market } from "./preferences"
import { Customer, StoreLayout } from "./store-layout"

type Canvas = typeof definition

function Home({
  data,
  messages,
  images,
  locale,
  params,
}: PageProps<Canvas, "home">) {
  const { artwork } = images
  const page = { pageId: "home", locale, params }
  const { bindings } = definition.pages.home

  return (
    <div className="grid gap-10 sm:gap-14">
      <section
        className={
          artwork
            ? "grid overflow-hidden rounded-2xl bg-muted/55 lg:grid-cols-2"
            : "rounded-2xl bg-muted/55"
        }
      >
        <div className="grid content-center justify-items-start gap-5 p-6 sm:p-10 lg:p-14">
          <div
            aria-hidden="true"
            className="h-1 w-9 rounded-full bg-(--theme-accent)"
          />
          <h1 className="text-4xl leading-tight font-semibold tracking-tight wrap-anywhere sm:text-5xl lg:text-6xl">
            {data.profile.name}
          </h1>
          <p className="max-w-prose text-base leading-relaxed text-muted-foreground sm:text-lg">
            {messages.welcome}
          </p>
          {data.products.items.length > 0 && (
            <PageLink
              pageId={page.pageId}
              locale={locale}
              hash={sections.products}
              className={buttonStyles()}
            >
              {messages.products}
            </PageLink>
          )}
        </div>
        {artwork && (
          <img
            {...artwork}
            fetchPriority="high"
            className="aspect-video h-full w-full object-cover lg:aspect-[5/4]"
          />
        )}
      </section>
      <CatalogSection
        id={sections.products}
        title={messages.products}
        list={data.products}
        emptyLabel={messages["empty-products"]}
        nextLabel={messages["next-products"]}
        cursorQuery={bindings.products.params.cursorQuery}
        page={page}
        kind="product"
      />
      <CatalogSection
        id={sections.categories}
        title={messages.categories}
        list={data.categories}
        emptyLabel={messages["empty-categories"]}
        nextLabel={messages.next}
        cursorQuery={bindings.categories.params.cursorQuery}
        page={page}
        kind="category"
      />
    </div>
  )
}

function Category({
  data,
  locale,
  params,
  messages,
}: PageProps<Canvas, "category">) {
  const page = { pageId: "category", locale, params }
  const { bindings } = definition.pages.category

  return (
    <div className="grid gap-10 sm:gap-14">
      <header className="grid gap-4">
        <h1 className="text-4xl font-semibold tracking-tight wrap-anywhere sm:text-5xl">
          {data.category.name}
        </h1>
        {data.category.description && (
          <p className="max-w-prose leading-relaxed wrap-anywhere whitespace-pre-line text-muted-foreground">
            {data.category.description}
          </p>
        )}
        {data.category.image && (
          <img
            {...data.category.image}
            className="max-h-96 w-full rounded-2xl bg-muted/40 object-cover"
          />
        )}
      </header>
      <CatalogSection
        id={sections.products}
        title={messages.products}
        list={data.products}
        emptyLabel={messages["empty-products"]}
        nextLabel={messages["next-products"]}
        cursorQuery={bindings.products.params.cursorQuery}
        page={page}
        kind="product"
      />
      <CatalogSection
        id="category-children"
        title={messages.children}
        list={data.children}
        emptyLabel={messages["empty-children"]}
        nextLabel={messages.next}
        cursorQuery={bindings.children.params.cursorQuery}
        page={page}
        kind="category"
      />
    </div>
  )
}

type FormPage = "login" | "register" | "account" | "cart" | "checkout"

function formPage(id: FormPage) {
  return function FormContent({
    messages,
    slots,
  }: PageProps<Canvas, FormPage>) {
    const credentials = id === "login" || id === "register"
    return (
      <section
        className={
          credentials
            ? "grid min-w-0 gap-6 sm:gap-8"
            : "mx-auto grid w-full max-w-6xl min-w-0 gap-5 sm:gap-7"
        }
      >
        <h1 className="text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">
          {messages[id]}
        </h1>
        {slots.form}
      </section>
    )
  }
}

export const theme = defineImplementation({
  definition,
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
  layouts: {
    editorial: StoreLayout,
    identity: (props) => <StoreLayout {...props} narrow />,
  },
  fragments: {
    account: { source: "customer-account", render: Account },
    cart: { source: "customer-cart", render: Cart },
    checkout: { source: "customer-checkout", render: Checkout },
    customer: { source: "customer-menu", render: Customer },
    market: { source: "market-selector", render: Market },
    "sign-in": { source: "customer-login", render: SignIn },
    "sign-up": { source: "customer-register", render: SignUp },
  },
  fonts: {
    sans: { ar: { className: "font-sans" }, en: { className: "font-sans" } },
    serif: { ar: { className: "font-serif" }, en: { className: "font-serif" } },
  },
})
