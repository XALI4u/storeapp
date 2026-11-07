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
    <div className="grid min-h-svh bg-background text-foreground md:grid-cols-[minmax(14rem,1fr)_3fr]">
      <header className="border-b border-border p-8 md:border-e md:border-b-0">
        <div className="flex h-full flex-col items-start justify-between gap-8">
          <PageLink
            pageId="home"
            locale={locale}
            className="text-2xl font-semibold"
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
