import type { CSSProperties, ReactNode } from "react"
import type {
  ThemeImplementation,
  ViewContext,
  PublicBindingValues,
} from "@workspace/theme-contract/definition"

import { publicBindings } from "./view-data"

/** Public composition only: private slots are opaque elements supplied by core. */
export function ThemeView({
  theme,
  pageId,
  context,
  pageSlots,
  layoutSlots,
  pageData,
  layoutData,
  pending = false,
}: {
  theme: ThemeImplementation
  pageId: string
  context: ViewContext
  pageSlots: Readonly<Record<string, ReactNode>>
  layoutSlots: Readonly<Record<string, ReactNode>>
  pageData?: PublicBindingValues
  layoutData?: PublicBindingValues
  pending?: boolean
}) {
  const definition = theme.definition.pages[pageId]
  const Page = theme.pages[pageId]
  if (!definition || !Page)
    throw new Error(`THEME_PAGE_NOT_IMPLEMENTED: ${pageId}`)
  const layout = theme.definition.layouts[definition.layoutId]!
  const Layout = theme.layouts[definition.layoutId]!
  const variables: Record<string, string> = {}
  const fonts: string[] = []
  for (const [key, field] of Object.entries(theme.definition.settings.fields)) {
    if (field.kind === "color")
      variables[`--theme-${key}`] = context.settings[key] as string
    if (field.kind === "font")
      fonts.push(
        theme.fonts[context.settings[key] as string]![context.locale]!.className
      )
  }
  return (
    <div
      data-store-theme={theme.definition.id}
      data-theme-layout="defined"
      className={fonts.join(" ")}
      style={variables as CSSProperties}
    >
      <a href="#store-content" className={layout.skipLinkClassName}>
        {context.messages[layout.skipLinkLabelKey]}
      </a>
      <Layout
        {...context}
        data={publicBindings(layout.bindings, context.store, layoutData)}
        slots={layoutSlots}
        content={
          <main
            id="store-content"
            tabIndex={-1}
            className={layout.mainClassName}
          >
            {pending ? (
              <div
                data-store-state="loading"
                aria-busy="true"
                className="grid animate-pulse gap-6 py-12"
              >
                <div
                  aria-hidden="true"
                  className="h-10 w-1/2 rounded bg-muted"
                />
                <div aria-hidden="true" className="h-40 rounded bg-muted" />
              </div>
            ) : (
              <Page
                {...context}
                data={publicBindings(
                  definition.bindings,
                  context.store,
                  pageData
                )}
                slots={pageSlots}
              />
            )}
          </main>
        }
      />
    </div>
  )
}
