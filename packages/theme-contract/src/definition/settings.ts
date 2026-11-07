import { fail, keys, record, text, id } from "./check.ts"
import type {
  ImageRef,
  SettingValue,
  SettingsValues,
  ThemeDefinition,
  ImageAsset,
  SettingField,
} from "./types.ts"

export function imageAssetFits(
  field: Pick<
    Extract<SettingField, { kind: "image" }>,
    "minWidth" | "minHeight" | "aspectRatio"
  >,
  asset: Pick<ImageAsset, "width" | "height">
) {
  return (
    (field.minWidth === undefined || asset.width >= field.minWidth) &&
    (field.minHeight === undefined || asset.height >= field.minHeight) &&
    (field.aspectRatio === undefined ||
      asset.width / asset.height === field.aspectRatio)
  )
}

export function parseImageRef(value: unknown, path = "image"): ImageRef {
  const ref = record(value, path)
  keys(ref, ["kind", "id"], [], path)
  if (ref.kind !== "asset" && ref.kind !== "media")
    fail("INVALID_IMAGE_REF", path)
  if (ref.kind === "asset") id(ref.id, `${path}.id`)
  else {
    text(ref.id, `${path}.id`)
    if (!/^[a-zA-Z0-9_-]+$/.test(ref.id)) fail("INVALID_MEDIA_ID", `${path}.id`)
  }
  return { kind: ref.kind, id: ref.id as string }
}

/** Shape validation only; media existence, readiness and rights need the service. */
export function parseSettings<D extends ThemeDefinition>(
  definition: D,
  value: unknown
): SettingsValues<D["settings"]> {
  const input = record(value, "settings")
  keys(input, Object.keys(definition.settings.fields), [], "settings")
  const result: Record<string, SettingValue> = {}
  for (const [key, field] of Object.entries(definition.settings.fields)) {
    const path = `settings.${key}`
    const raw = input[key]
    switch (field.kind) {
      case "color":
        if (typeof raw !== "string" || !/^#[0-9a-f]{6}$/i.test(raw))
          fail("INVALID_COLOR", path)
        result[key] = raw
        break
      case "font":
        if (typeof raw !== "string" || !field.options.includes(raw))
          fail("INVALID_FONT", path)
        result[key] = raw
        break
      case "visibility":
        if (typeof raw !== "boolean") fail("INVALID_VISIBILITY", path)
        result[key] = raw
        break
      case "image": {
        if (raw === null) {
          if (field.required) fail("REQUIRED_IMAGE", path)
          result[key] = null
          break
        }
        const ref = parseImageRef(raw, path)
        if (ref.kind === "asset") {
          const asset = definition.assets.images[ref.id]
          if (!asset) fail("UNKNOWN_IMAGE_ASSET", path)
          if (!imageAssetFits(field, asset))
            fail("IMAGE_DIMENSIONS_MISMATCH", path)
        }
        result[key] = ref
        break
      }
    }
  }
  return result as SettingsValues<D["settings"]>
}
export function defaultSettings<D extends ThemeDefinition>(definition: D) {
  return parseSettings(
    definition,
    Object.fromEntries(
      Object.entries(definition.settings.fields).map(([key, field]) => [
        key,
        field.default,
      ])
    )
  )
}
