import { themeId, type RegisteredTheme } from "@workspace/themes/catalog"

/** Discovery comes from the same definitions as the badges, never capabilities. */
export function themeCategoryOptions(
  entries: readonly RegisteredTheme[],
  locale: string
) {
  const categories = new Map<
    string,
    { id: string; label: string; themeIds: string[] }
  >()
  for (const entry of entries) {
    if (entry.kind !== "defined") continue
    const messages = entry.definition.messages[locale]
    if (!messages) continue
    for (const category of entry.definition.categories) {
      const label = messages.strings[category.labelKey]
      if (!label) continue
      const option = categories.get(category.id) ?? {
        id: category.id,
        label,
        themeIds: [],
      }
      option.themeIds.push(themeId(entry))
      categories.set(category.id, option)
    }
  }
  return [...categories.values()]
}
