import type {
  FragmentProps,
  LayoutProps,
} from "@workspace/theme-contract/definition"
import { PageLink } from "./page-link"
import {
  FolderLibraryIcon,
  LibraryIcon,
  ShoppingBag01Icon,
  UserIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Language } from "./preferences"
import type { definition } from "./manifest"

type Folio = typeof definition
export const libraryAnchor = "folio-library"

export function Customer({
  data,
  locale,
  messages: m,
}: FragmentProps<"customer-menu", Folio>) {
  return (
    <PageLink
      pageId={data.status === "guest" ? "login" : "account"}
      locale={locale}
    >
      <HugeiconsIcon icon={UserIcon} size={18} aria-hidden="true" />
      {data.status === "guest" ? m.login : m.account}
    </PageLink>
  )
}

export function FolioLayout({
  store,
  content,
  pending,
  locale,
  slots,
  messages: m,
}: LayoutProps<Folio, "folio">) {
  const home = { pageId: "home", locale }
  return (
    <div className="folio-workspace">
      <a href="#store-content" className="sr-only focus:not-sr-only">
        {m.skip}
      </a>
      <header className="folio-rail">
        <PageLink {...home} className="folio-brand">
          <HugeiconsIcon icon={LibraryIcon} size={23} aria-hidden="true" />
          <span>{store.name}</span>
        </PageLink>
        <nav className="folio-destinations" aria-label={m.navigation}>
          <PageLink {...home} hash={libraryAnchor}>
            <HugeiconsIcon
              icon={FolderLibraryIcon}
              size={18}
              aria-hidden="true"
            />
            {m.browse}
          </PageLink>
          <PageLink pageId="cart" locale={locale}>
            <HugeiconsIcon
              icon={ShoppingBag01Icon}
              size={18}
              aria-hidden="true"
            />
            {m.cart}
          </PageLink>
          {slots.menu}
        </nav>
        <div className="folio-utility">
          {slots.market}
          <Language label={m.language} />
        </div>
      </header>
      <main
        id="store-content"
        tabIndex={-1}
        className="folio-main"
        aria-busy={pending || undefined}
      >
        {pending ? (
          <div role="status" className="grid gap-4">
            <span className="sr-only">{m["loading-page"]}</span>
            <div
              aria-hidden="true"
              className="h-12 w-1/2 border-b border-(--folio-divider) bg-(--folio-panel) motion-safe:animate-pulse"
            />
            <div
              aria-hidden="true"
              className="h-40 border border-(--folio-divider) bg-(--folio-panel) motion-safe:animate-pulse"
            />
          </div>
        ) : (
          content
        )}
      </main>
    </div>
  )
}
