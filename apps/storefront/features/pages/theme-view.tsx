import type { CSSProperties, ReactNode } from "react"
import type {
  ThemeImplementation,
  ViewContext,
  PublicBinding,
  ImageView,
  TextSource,
} from "@workspace/theme-contract/definition"

export function publicBindings(
  bindings: Readonly<Record<string, PublicBinding>>,
  store: { name: string }
) {
  return Object.fromEntries(
    Object.entries(bindings).map(([key, binding]) => {
      if (binding.source !== "store-profile")
        throw new Error("UNAVAILABLE_PUBLIC_SOURCE")
      return [key, { name: store.name }]
    })
  )
}

export function themeImages(
  theme: ThemeImplementation,
  settings: ViewContext["settings"],
  locale: string,
  media: Readonly<Record<string, Omit<ImageView, "alt">>> = {}
) {
  const images: Record<string, ImageView | null> = {}
  for (const [key, field] of Object.entries(theme.definition.settings.fields)) {
    if (field.kind !== "image") continue
    const value = settings[key]
    if (value === null) {
      images[key] = null
      continue
    }
    if (!value || typeof value !== "object")
      throw new Error("INVALID_IMAGE_SETTING")
    const asset =
      value.kind === "media"
        ? media[value.id]
        : theme.definition.assets.images[value.id]
    if (!asset) {
      if (value.kind === "asset") throw new Error("UNKNOWN_IMAGE_ASSET")
      images[key] = null
      continue
    }
    images[key] = {
      ...asset,
      alt:
        field.alt.kind === "decorative"
          ? ""
          : theme.definition.messages[locale]!.strings[field.alt.key]!,
    }
  }
  return images
}

export function metadataText(
  source: TextSource,
  messages: ViewContext["messages"],
  data: ReturnType<typeof publicBindings>
) {
  const text =
    source.kind === "message"
      ? messages[source.key]
      : data[source.binding]?.[source.field]
  if (typeof text !== "string" || !text)
    throw new Error("MISSING_PAGE_METADATA")
  return text
}

/** Public composition only: private slots are opaque elements supplied by core. */
export function ThemeView({
  theme,
  pageId,
  context,
  pageSlots,
  layoutSlots,
}: {
  theme: ThemeImplementation
  pageId: string
  context: ViewContext
  pageSlots: Readonly<Record<string, ReactNode>>
  layoutSlots: Readonly<Record<string, ReactNode>>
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
        data={publicBindings(layout.bindings, context.store)}
        slots={layoutSlots}
        content={
          <main
            id="store-content"
            tabIndex={-1}
            className={layout.mainClassName}
          >
            <Page
              {...context}
              data={publicBindings(definition.bindings, context.store)}
              slots={pageSlots}
            />
          </main>
        }
      />
    </div>
  )
}
