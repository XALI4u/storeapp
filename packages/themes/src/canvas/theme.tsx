import { Product, Products } from "./products"
import {
  defineImplementation,
  type LayoutProps,
  type PageProps,
} from "@workspace/theme-contract/definition"
import {
  PageLink,
  PageLocaleSwitcher,
} from "@workspace/theme-contract/navigation"
import { definition } from "./manifest"

type Canvas = typeof definition

function Editorial({
  content,
  store,
  locale,
  slots,
  messages,
}: LayoutProps<Canvas, "editorial">) {
  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-5">
          <PageLink pageId="home" locale={locale} className="font-semibold">
            {store.name}
          </PageLink>
          <div className="flex items-center gap-4">
            <PageLink pageId="cart" locale={locale}>
              {messages.cart}
            </PageLink>
            {slots.market}
            <PageLocaleSwitcher />
            {slots.menu}
          </div>
        </div>
      </header>
      {content}
    </div>
  )
}

function Identity({
  content,
  locale,
  messages,
}: LayoutProps<Canvas, "identity">) {
  return (
    <div className="min-h-svh bg-muted/40 text-foreground">
      <div className="mx-auto max-w-xl px-6 pt-8">
        <PageLink
          pageId="home"
          locale={locale}
          className="text-sm underline underline-offset-4"
        >
          {messages.home}
        </PageLink>
      </div>
      {content}
    </div>
  )
}

function Home({
  data,
  messages,
  images,
  locale,
  params,
}: PageProps<Canvas, "home">) {
  const artwork = images.artwork
  return (
    <>
      <section
        className={
          artwork
            ? "grid items-center gap-10 lg:grid-cols-[1fr_1.15fr]"
            : "max-w-4xl py-12"
        }
      >
        <div className="space-y-6">
          <div
            aria-hidden="true"
            className="h-1 w-20 rounded-full bg-[var(--theme-accent)]"
          />
          <h1 className="text-5xl leading-tight font-semibold break-words sm:text-7xl">
            {data.profile.name}
          </h1>
          <p className="text-xl leading-relaxed text-muted-foreground">
            {messages.welcome}
          </p>
        </div>
        {artwork && (
          <img
            {...artwork}
            fetchPriority="high"
            className="h-auto w-full rounded-[2rem] object-cover"
          />
        )}
      </section>
      <section
        id="canvas-categories"
        className="grid gap-6 pt-12"
        aria-label={messages.categories}
      >
        <h2 className="text-3xl font-semibold">{messages.categories}</h2>
        {data.categories.items.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.categories.items.map((item) => (
              <article
                key={item.id}
                className="grid gap-3 rounded-xl border border-border p-5"
              >
                {item.image && (
                  <img
                    {...item.image}
                    loading="lazy"
                    className="aspect-video h-auto w-full rounded-lg object-cover"
                  />
                )}
                <h3 className="text-lg font-medium">
                  {item.target ? (
                    <PageLink
                      {...item.target}
                      className="underline-offset-4 hover:underline"
                    >
                      {item.name}
                    </PageLink>
                  ) : (
                    item.name
                  )}
                </h3>
              </article>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground">
            {messages["empty-categories"]}
          </p>
        )}
        {data.categories.next && (
          <PageLink
            pageId="home"
            locale={locale}
            params={params}
            query={[
              [
                definition.pages.home.bindings.categories.params.cursorQuery,
                data.categories.next,
              ],
            ]}
            hash="canvas-categories"
            className="w-fit underline underline-offset-4"
          >
            {messages.next}
          </PageLink>
        )}
      </section>
      <Products
        list={data.products}
        pageId="home"
        locale={locale}
        params={{}}
        messages={messages}
      />
    </>
  )
}

type IdentityPage = "login" | "register" | "account" | "cart" | "checkout"
function Category({
  data,
  locale,
  params,
  messages,
}: PageProps<Canvas, "category">) {
  return (
    <section className="grid gap-8">
      <div className="grid gap-4">
        <h1 className="text-4xl font-semibold">{data.category.name}</h1>
        {data.category.description && (
          <p className="max-w-3xl leading-relaxed whitespace-pre-line text-muted-foreground">
            {data.category.description}
          </p>
        )}
        {data.category.image && (
          <img
            {...data.category.image}
            className="h-auto max-h-96 w-full rounded-2xl object-contain"
          />
        )}
      </div>
      <section className="grid gap-4" aria-labelledby="category-children">
        <h2 id="category-children" className="text-2xl font-semibold">
          {messages.children}
        </h2>
        {data.children.items.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.children.items.map((item) => (
              <article
                key={item.id}
                className="grid gap-3 rounded-xl border border-border p-5"
              >
                {item.image && (
                  <img
                    {...item.image}
                    loading="lazy"
                    className="aspect-video h-auto w-full rounded-lg object-cover"
                  />
                )}
                <h3 className="text-lg font-medium">
                  {item.target ? (
                    <PageLink {...item.target}>{item.name}</PageLink>
                  ) : (
                    item.name
                  )}
                </h3>
              </article>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground">
            {messages["empty-categories"]}
          </p>
        )}
      </section>
      {data.children.next && (
        <PageLink
          pageId="category"
          locale={locale}
          params={params}
          query={[
            [
              definition.pages.category.bindings.children.params.cursorQuery,
              data.children.next,
            ],
          ]}
          className="w-fit underline underline-offset-4"
        >
          {messages.next}
        </PageLink>
      )}
      <Products
        list={data.products}
        pageId="category"
        locale={locale}
        params={params}
        messages={messages}
      />
    </section>
  )
}
function identityPage(id: IdentityPage) {
  return function IdentityContent({
    messages,
    slots,
  }: PageProps<Canvas, IdentityPage>) {
    return (
      <section className="grid gap-6 rounded-2xl border border-border bg-background p-6 sm:p-8">
        <h1 className="text-3xl leading-tight font-semibold">{messages[id]}</h1>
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
    login: identityPage("login"),
    register: identityPage("register"),
    account: identityPage("account"),
    cart: identityPage("cart"),
    checkout: identityPage("checkout"),
  },
  layouts: { editorial: Editorial, identity: Identity },
  fragments: {},
  fonts: {
    sans: { ar: { className: "font-sans" }, en: { className: "font-sans" } },
    serif: { ar: { className: "font-serif" }, en: { className: "font-serif" } },
  },
})
