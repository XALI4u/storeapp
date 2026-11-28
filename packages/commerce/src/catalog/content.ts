// Shared editorial limits follow the existing category content policy.
export const CONTENT_LIMITS = {
  name: 200,
  slug: 200,
  description: 10000,
  seoTitle: 200,
  seoDescription: 500,
  imageAlt: 500,
} as const
export type ContentTranslation = Record<keyof typeof CONTENT_LIMITS, string>
export function validateTranslations(
  raw: Record<string, unknown>,
  imageId: unknown,
  defaultLocale: string,
  invalid: () => never,
  invalidImage: () => never
): Record<string, ContentTranslation> {
  const result: Record<string, ContentTranslation> = {}
  const fields = Object.keys(CONTENT_LIMITS) as (keyof typeof CONTENT_LIMITS)[]
  for (const [locale, value] of Object.entries(raw)) {
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      Object.keys(value).some(
        (key) => !fields.includes(key as keyof typeof CONTENT_LIMITS)
      )
    )
      invalid()
    const entry = value as Record<string, unknown>
    const text = Object.fromEntries(
      fields.map((field) => {
        const value = entry[field]
        if (
          typeof value !== "string" ||
          value.length > CONTENT_LIMITS[field] ||
          /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
        )
          return invalid()
        return [field, value.trim().normalize("NFC")]
      })
    ) as ContentTranslation
    if (
      !text.name ||
      !text.slug ||
      !/^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u.test(text.slug)
    )
      invalid()
    if (imageId && !text.imageAlt) invalidImage()
    result[locale] = text
  }
  if (!Object.hasOwn(result, defaultLocale)) invalid()
  return result
}
