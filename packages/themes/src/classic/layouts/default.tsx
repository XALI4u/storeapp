import type { LayoutProps } from "@workspace/theme-contract/definition"
import { PageLink } from "@workspace/theme-contract/navigation"
import type { definition } from "../manifest"

export function DefaultLayout({
  content,
  store,
  locale,
  slots,
}: LayoutProps<typeof definition, "default">) {
  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 p-6">
          <PageLink
            pageId="home"
            locale={locale}
            className="text-lg font-semibold"
          >
            {store.name}
          </PageLink>
          {slots.menu}
        </div>
      </header>
      {content}
    </div>
  )
}
