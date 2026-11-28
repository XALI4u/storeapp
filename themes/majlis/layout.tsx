import type {
  FragmentProps,
  LayoutProps,
} from "@workspace/theme-contract/definition"
import { PageLink } from "./page-link"
import { ReadingLanguage } from "./language"
import type { definition } from "./manifest"

type Majlis = typeof definition
export const plansAnchor = "majlis-plans"

export function MemberLink({
  data,
  locale,
  messages: m,
}: FragmentProps<"customer-menu", Majlis>) {
  return (
    <PageLink
      className="majlis-member-link"
      pageId={data.status === "guest" ? "login" : "account"}
      locale={locale}
    >
      {data.status === "guest" ? m.login : m["members-area"]}
    </PageLink>
  )
}

export function MajlisLayout({
  content,
  pending,
  locale,
  slots,
  store,
  messages: m,
}: LayoutProps<Majlis, "majlis">) {
  return (
    <div className="majlis-journal">
      <a href="#store-content" className="sr-only focus:not-sr-only">
        {m.skip}
      </a>
      <header className="majlis-masthead">
        <ReadingLanguage label={m.language} />
        <PageLink className="majlis-wordmark" pageId="home" locale={locale}>
          {store.name}
        </PageLink>
        <nav aria-label={m.navigation}>{slots.menu}</nav>
      </header>
      <main
        id="store-content"
        tabIndex={-1}
        className="majlis-main"
        aria-busy={pending || undefined}
      >
        {pending ? (
          <div role="status" className="grid gap-4">
            <span className="sr-only">{m["loading-page"]}</span>
            <div
              aria-hidden="true"
              className="mx-auto h-10 w-2/3 rounded-full bg-(--majlis-border) motion-safe:animate-pulse"
            />
            <div
              aria-hidden="true"
              className="h-36 rounded-2xl border border-(--majlis-border) bg-background motion-safe:animate-pulse"
            />
          </div>
        ) : (
          content
        )}
      </main>
      <footer className="majlis-colophon">
        <PageLink pageId="home" locale={locale}>
          {store.name}
        </PageLink>
        <PageLink pageId="home" locale={locale} hash={plansAnchor}>
          {m.plans}
        </PageLink>
      </footer>
    </div>
  )
}
