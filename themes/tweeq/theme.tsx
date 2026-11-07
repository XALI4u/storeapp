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
import { layout } from "./layout"
import { Home } from "./pages/home"
import { Category } from "./pages/categories"

function Layout({
  content,
  store,
  locale,
  messages,
  slots,
}: LayoutProps<typeof definition, "default">) {
  return (
    <div className={layout.root}>
      <header className={layout.header}>
        <div className={layout.headerInner}>
          <PageLink pageId="home" locale={locale} className={layout.brand}>
            {store.name}
          </PageLink>
          <div className={layout.tools}>
            <PageLink
              pageId="home"
              locale={locale}
              hash="tweeq-categories"
              className="text-sm underline-offset-4 hover:underline"
            >
              {messages.categories}
            </PageLink>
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
  slots,
}: PageProps<typeof definition, "login" | "register" | "account">) {
  return (
    <section className="mx-auto grid max-w-xl gap-6 py-12">
      {slots.form}
    </section>
  )
}
export const theme = defineImplementation({
  definition,
  pages: {
    home: Home,
    category: Category,
    login: Identity,
    register: Identity,
    account: Identity,
  },
  layouts: { default: Layout },
  fragments: {},
  fonts: {},
})
