import { validateTranslations } from "../content.ts"
import {
  CATEGORY_STATUSES,
  CategoryError,
  type CategoryInput,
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
  const translations = validateTranslations(
    raw,
    data.imageId,
    defaultLocale,
    () => {
      throw new CategoryError("invalid")
    },
    () => {
      throw new CategoryError("invalidImage")
    }
  )
  return {
    parentId: data.parentId as string | null,
    position: data.position as number,
    status: data.status as CategoryInput["status"],
    imageId: data.imageId as string | null,
    translations,
  }
}
