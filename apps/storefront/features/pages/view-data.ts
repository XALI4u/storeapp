import type {
  ThemeImplementation,
  ViewContext,
  PublicBinding,
  ImageView,
  TextSource,
  PublicBindingValues,
} from "@workspace/theme-contract/definition"

export function publicBindings(
  bindings: Readonly<Record<string, PublicBinding>>,
  store: { name: string },
  resolved: PublicBindingValues = {}
): PublicBindingValues {
  return Object.fromEntries(
    Object.entries(bindings).map(([key, binding]) => {
      if (binding.source === "store-profile") return [key, { name: store.name }]
      const value = resolved[key]
      if (!value) throw new Error("UNAVAILABLE_PUBLIC_SOURCE")
      return [key, value]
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
      : data[source.binding] && Reflect.get(data[source.binding]!, source.field)
  if (typeof text !== "string" || !text)
    throw new Error("MISSING_PAGE_METADATA")
  return text
}
