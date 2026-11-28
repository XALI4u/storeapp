import { OFFER_MODES } from "../variants/contracts.ts"
import { validateTranslations } from "../content.ts"
import { ITEM_STATUSES, ItemError, type ItemInput } from "./contracts.ts"

export const isItemId = (value: unknown): value is string =>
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
    throw new ItemError("invalid")
  return value as Record<string, unknown>
}
export function validateItem(
  input: unknown,
  locales: readonly string[],
  defaultLocale: string
): ItemInput {
  const data = record(input, [
    "status",
    "imageId",
    "translations",
    "editorMode",
  ])
  const editorMode = OFFER_MODES.find((mode) => mode === data.editorMode)
  if (data.editorMode !== undefined && !editorMode)
    throw new ItemError("invalid")
  if (data.imageId !== null && !isItemId(data.imageId))
    throw new ItemError("invalidImage")
  if (!ITEM_STATUSES.includes(data.status as ItemInput["status"]))
    throw new ItemError("invalid")
  const raw = record(data.translations, locales)
  const translations = validateTranslations(
    raw,
    data.imageId,
    defaultLocale,
    () => {
      throw new ItemError("invalid")
    },
    () => {
      throw new ItemError("invalidImage")
    }
  )
  return {
    status: data.status as ItemInput["status"],
    imageId: data.imageId as string | null,
    ...(editorMode && { editorMode }),
    translations,
  }
}
