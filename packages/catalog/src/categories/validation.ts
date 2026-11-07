import {
  CATEGORY_LIMITS,
  CATEGORY_STATUSES,
  CategoryError,
  type CategoryInput,
  type CategoryTranslation,
} from "./contracts.ts"

export const isCategoryId = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
    value
  )

function record(value: unknown, keys: readonly string[]) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !keys.includes(key))
  )
    throw new CategoryError("invalid")
  return value as Record<string, unknown>
}
export function validateCategory(
  input: unknown,
  locales: readonly string[],
  defaultLocale: string
): CategoryInput {
  const data = record(input, [
    "parentId",
    "position",
    "status",
    "imageId",
    "translations",
  ])
  if (data.parentId !== null && !isCategoryId(data.parentId))
    throw new CategoryError("invalidParent")
  if (data.imageId !== null && !isCategoryId(data.imageId))
    throw new CategoryError("invalidImage")
  if (
    !Number.isSafeInteger(data.position) ||
    (data.position as number) < 0 ||
    !CATEGORY_STATUSES.includes(data.status as CategoryInput["status"])
  )
    throw new CategoryError("invalid")
  const raw = record(data.translations, locales)
  const translations: Record<string, CategoryTranslation> = {}
  const fields = [
    "name",
    "slug",
    "description",
    "seoTitle",
    "seoDescription",
    "imageAlt",
  ] as const
  for (const [locale, value] of Object.entries(raw)) {
    const entry = record(value, fields)
    const text = Object.fromEntries(
      fields.map((field) => {
        if (
          typeof entry[field] !== "string" ||
          entry[field].length > CATEGORY_LIMITS[field] ||
          /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(entry[field])
        )
          throw new CategoryError("invalid")
        return [field, entry[field].trim().normalize("NFC")]
      })
    ) as CategoryTranslation
    if (
      !text.name ||
      !text.slug ||
      !/^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u.test(text.slug)
    )
      throw new CategoryError("invalid")
    if (data.imageId && !text.imageAlt) throw new CategoryError("invalidImage")
    translations[locale] = text
  }
  if (!Object.hasOwn(translations, defaultLocale))
    throw new CategoryError("invalid")
  return {
    parentId: data.parentId as string | null,
    position: data.position as number,
    status: data.status as CategoryInput["status"],
    imageId: data.imageId as string | null,
    translations,
  }
}
