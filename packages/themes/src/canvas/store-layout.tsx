import { buttonStyles } from "./ui/button"
import { HugeiconsIcon } from "@hugeicons/react"
import { ShoppingBag01Icon } from "@hugeicons/core-free-icons"
import type {
  FragmentProps,
  LayoutProps,
} from "@workspace/theme-contract/definition"
import { PageLink } from "./page-link"
import { Language } from "./preferences"
import { homeSections, sections, shellWidth } from "./presentation"
import type { definition } from "./manifest"

export function Customer({
  data,
  locale,
  messages,
}: FragmentProps<"customer-menu", typeof definition>) {
  return (
    <PageLink
      pageId={data.status === "guest" ? "login" : "account"}
      locale={locale}
      className={buttonStyles({ variant: "ghost" })}
    >
      {data.status === "guest" ? messages.login : messages.account}
    </PageLink>
  )
}

export function StoreLayout({
  content,
  pending,
  narrow = false,
  store,
  locale,
  slots,
  messages,
}: LayoutProps<typeof definition, "editorial" | "identity"> & {
  narrow?: boolean
}) {
  const home = { pageId: "home", locale }

  return (
    <div className="flex min-h-svh min-w-0 flex-col bg-background text-foreground">
      <a
        href="#store-content"
        className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-40 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:text-foreground"
      >
        {messages.skip}
      </a>
      <header className="relative z-20 border-b border-border bg-background">
        <div
          className={`${shellWidth} grid items-center gap-x-3 sm:grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]`}
        >
          <PageLink
            {...home}
            className="w-fit max-w-full py-3 text-xl leading-tight font-bold tracking-tight wrap-anywhere sm:text-2xl"
          >
            {store.name}
          </PageLink>
          <nav
            aria-label={messages.navigation}
            className="order-last col-span-full flex flex-wrap items-center gap-x-6 border-t border-border py-1 text-sm font-medium lg:order-none lg:col-span-1 lg:border-t-0"
          >
            {homeSections.map(({ id, label }) => (
              <PageLink
                key={id}
                {...home}
                hash={id}
                className="inline-flex min-h-10 items-center text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                {messages[label]}
              </PageLink>
            ))}
          </nav>
          <div className="flex min-w-0 flex-wrap items-center gap-1 py-2 sm:justify-end">
            {"market" in slots && slots.market}
            <Language label={messages.language} />
            {"menu" in slots && slots.menu}
            <PageLink
              pageId="cart"
              locale={locale}
              className={buttonStyles({ variant: "ghost" })}
            >
              <HugeiconsIcon
                icon={ShoppingBag01Icon}
                aria-hidden="true"
                size={18}
              />
              {messages.cart}
            </PageLink>
          </div>
        </div>
      </header>
      <main
        id="store-content"
        tabIndex={-1}
        className={`mx-auto w-full min-w-0 px-4 py-7 sm:px-8 sm:py-12 ${narrow ? "max-w-2xl" : "max-w-7xl"}`}
        aria-busy={pending || undefined}
      >
        {pending ? (
          <div role="status" className="grid gap-6 lg:grid-cols-2">
            <span className="sr-only">{messages["loading-page"]}</span>
            <div
              aria-hidden="true"
              className="aspect-square w-full rounded-xl bg-muted motion-safe:animate-pulse"
            />
            <div
              aria-hidden="true"
              className="grid content-start gap-4 py-4 motion-safe:animate-pulse"
            >
              <div className="h-8 w-3/4 rounded-md bg-muted" />
              <div className="h-4 w-full rounded-md bg-muted" />
              <div className="h-4 w-2/3 rounded-md bg-muted" />
            </div>
          </div>
        ) : (
          content
        )}
      </main>
      <footer className="mt-auto border-t border-border bg-muted/35">
        <div
          className={`${shellWidth} flex flex-wrap items-center justify-between gap-x-8 gap-y-4 py-8`}
        >
          <PageLink {...home} className="font-semibold wrap-anywhere">
            {store.name}
          </PageLink>
          <nav
            aria-label={messages["footer-navigation"]}
            className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground"
          >
            <PageLink
              {...home}
              hash={sections.products}
              className="underline-offset-4 hover:text-foreground hover:underline"
            >
              {messages.products}
            </PageLink>
            <PageLink
              pageId="account"
              locale={locale}
              className="underline-offset-4 hover:text-foreground hover:underline"
            >
              {messages.account}
            </PageLink>
          </nav>
        </div>
      </footer>
    </div>
  )
}
