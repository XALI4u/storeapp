import { Suspense, type CSSProperties, type ReactNode } from "react"
import type {
  StoreView,
  ThemeLayout,
  ThemeSettings,
} from "@workspace/theme-contract"

/** Core owns the structure; a theme cannot omit or read the request slot. */
export function StoreLayout({
  layout,
  store,
  settings,
  skipLabel,
  headerActions,
  customer,
  children,
}: {
  layout: ThemeLayout
  store: StoreView
  settings: ThemeSettings
  skipLabel: string
  headerActions: ReactNode
  customer: ReactNode
  children: ReactNode
}) {
  return (
    <div
      className={layout.root}
      style={{ "--theme-accent": settings.accent } as CSSProperties}
    >
      <a href="#store-content" className={layout.skipLink}>
        {skipLabel}
      </a>
      <header className={layout.header}>
        <div className={layout.headerInner}>
          <span className={layout.brand}>{store.name}</span>
          <div className={layout.tools} data-store-slot="header-actions">
            <Suspense fallback={null}>{headerActions}</Suspense>
            <Suspense fallback={null}>
              <div data-store-slot="customer">{customer}</div>
            </Suspense>
          </div>
        </div>
      </header>
      <main id="store-content" tabIndex={-1} className={layout.main}>
        {children}
      </main>
    </div>
  )
}
