import type {
  FragmentProps,
  LayoutProps,
} from "@workspace/theme-contract/definition"
import { PageLink } from "../page-link"
import type { definition } from "../manifest"
import { indexSections } from "../catalog/sections"
import { Language } from "./preferences"

type Theme = typeof definition

export function CustomerLink({
  data,
  locale,
  messages,
}: FragmentProps<"customer-menu", Theme>) {
  return (
    <PageLink
      pageId={data.status === "guest" ? "login" : "account"}
      locale={locale}
    >
      {data.status === "guest" ? messages.login : messages.account}
    </PageLink>
  )
}

export function IndexShell({
  content,
  pending,
  locale,
  messages,
  slots,
  store,
}: LayoutProps<Theme, "index">) {
  const home = { pageId: "home", locale }
  return (
    <div className="fihris-store">
      <a
        href="#store-content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50"
      >
        {messages.skip}
      </a>
      <header className="fihris-header">
        <div className="fihris-tools">
          {slots.market}
          <Language label={messages.language} />
          <div className="fihris-account">{slots.menu}</div>
          <PageLink pageId="cart" locale={locale}>
            {messages.cart}
          </PageLink>
        </div>
        <PageLink {...home} className="fihris-wordmark">
          {store.name}
        </PageLink>
        <nav aria-label={messages.navigation} className="fihris-navigation">
          <PageLink {...home} hash={indexSections.products}>
            {messages.collection}
          </PageLink>
          <PageLink {...home} hash={indexSections.categories}>
            {messages.categories}
          </PageLink>
        </nav>
      </header>
      <main
        id="store-content"
        tabIndex={-1}
        className="fihris-main"
        aria-busy={pending || undefined}
      >
        {pending ? (
          <div role="status" className="grid gap-4">
            <span className="sr-only">{messages["loading-page"]}</span>
            <div
              aria-hidden="true"
              className="h-10 w-1/2 border-b border-(--fihris-rule) bg-(--fihris-soft) motion-safe:animate-pulse"
            />
            <div
              aria-hidden="true"
              className="h-44 bg-(--fihris-soft) motion-safe:animate-pulse"
            />
          </div>
        ) : (
          content
        )}
      </main>
      <footer className="fihris-footer">
        <PageLink {...home}>{store.name}</PageLink>
        <PageLink pageId="account" locale={locale}>
          {messages.account}
        </PageLink>
      </footer>
    </div>
  )
}
