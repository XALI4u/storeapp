import { fail, id, keys, record } from "./check.ts"
import { validateThemeDefinition } from "./definition.ts"
import type { ThemeDefinition, ThemeImplementation } from "./types.ts"

/** Compare data recursively without depending on property insertion order. */
export function sameDefinition(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true
  if (!left || !right || typeof left !== "object" || typeof right !== "object")
    return false
  if (Array.isArray(left) !== Array.isArray(right)) return false
  const a = Object.keys(left),
    b = Object.keys(right)
  return (
    a.length === b.length &&
    a.every(
      (key) =>
        Object.hasOwn(right, key) &&
        sameDefinition(
          (left as Record<string, unknown>)[key],
          (right as Record<string, unknown>)[key]
        )
    )
  )
}

export function validateThemeImplementation(
  value: unknown,
  expected?: ThemeDefinition
): ThemeImplementation {
  const theme = record(value, "theme")
  keys(
    theme,
    ["definition", "pages", "layouts", "fragments", "fonts"],
    [],
    "theme"
  )
  const definition = validateThemeDefinition(theme.definition)
  if (expected && !sameDefinition(definition, expected))
    fail("THEME_DEFINITION_MISMATCH", definition.id)
  for (const name of ["pages", "layouts"] as const) {
    const renderers = record(theme[name], name)
    keys(renderers, Object.keys(definition[name]), [], name)
    for (const [key, renderer] of Object.entries(renderers))
      if (typeof renderer !== "function")
        fail("INVALID_RENDERER", `${name}.${key}`)
  }
  const fragments = record(theme.fragments, "fragments")
  for (const [key, raw] of Object.entries(fragments)) {
    id(key, `fragments.${key}`)
    const fragment = record(raw, `fragments.${key}`)
    keys(fragment, ["source", "render"], [], `fragments.${key}`)
    if (typeof fragment.render !== "function")
      fail("INVALID_RENDERER", `fragments.${key}`)
  }
  const usedFragments = new Set<string>()
  for (const descriptor of [
    ...Object.values(definition.pages),
    ...Object.values(definition.layouts),
  ])
    for (const slot of Object.values(descriptor.slots)) {
      if (!slot.renderer) continue
      usedFragments.add(slot.renderer)
      const fragment = fragments[slot.renderer]
      if (!fragment || record(fragment, slot.renderer).source !== slot.source)
        fail("INVALID_FRAGMENT_SOURCE", `fragments.${slot.renderer}`)
    }
  for (const key of Object.keys(fragments))
    if (!usedFragments.has(key)) fail("UNDECLARED_FRAGMENT", `fragments.${key}`)
  const fonts = record(theme.fonts, "fonts")
  keys(fonts, Object.keys(definition.assets.fonts), [], "fonts")
  for (const [key, font] of Object.entries(definition.assets.fonts)) {
    const choices = record(fonts[key], `fonts.${key}`)
    keys(choices, font.locales, [], `fonts.${key}`)
    for (const [locale, raw] of Object.entries(choices)) {
      const choice = record(raw, `fonts.${key}.${locale}`)
      keys(choice, ["className"], [], `fonts.${key}.${locale}`)
      if (typeof choice.className !== "string" || !choice.className.trim())
        fail("INVALID_FONT_IMPLEMENTATION", `fonts.${key}.${locale}`)
    }
  }
  return value as ThemeImplementation
}

export function defineImplementation<const D extends ThemeDefinition>(
  theme: ThemeImplementation<D>
) {
  validateThemeImplementation(theme)
  return theme
}
