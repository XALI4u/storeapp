import {
  defineImplementation,
  type LayoutProps,
  type PageProps,
} from "@workspace/theme-contract/definition"
import { PageLink } from "@workspace/theme-contract/navigation"
import { definition } from "./manifest"

type Canvas = typeof definition

function Editorial({
  content,
  store,
  locale,
  slots,
}: LayoutProps<Canvas, "editorial">) {
  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-5">
          <PageLink pageId="home" locale={locale} className="font-semibold">
            {store.name}
          </PageLink>
          {slots.menu}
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

function Home({ data, messages, images }: PageProps<Canvas, "home">) {
  const artwork = images.artwork
  return (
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
  )
}

type IdentityPage = "login" | "register" | "account"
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
    login: identityPage("login"),
    register: identityPage("register"),
    account: identityPage("account"),
  },
  layouts: { editorial: Editorial, identity: Identity },
  fragments: {},
  fonts: {
    sans: { ar: { className: "font-sans" }, en: { className: "font-sans" } },
    serif: { ar: { className: "font-serif" }, en: { className: "font-serif" } },
  },
})
