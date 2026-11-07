import "server-only"
import {
  imageAssetFits,
  type SettingField,
} from "@workspace/theme-contract/definition"
import {
  mediaIds,
  mediaRecords,
  readReadyMedia,
} from "@workspace/database/media"
import {
  acknowledgePresentation,
  changePresentation,
  readPresentation,
} from "@workspace/database/store"
import {
  checkRegisteredThemeForSite,
  getRegisteredTheme,
  parseRegisteredSettings,
  type RegisteredTheme,
} from "@workspace/themes/catalog"
import { themeSiteRequirements } from "@workspace/themes/site"
import { isThemeId } from "@workspace/theme-contract"

type Db = Parameters<typeof readPresentation>[0]

export type ThemeMutationResult =
  "saved" | "savedPending" | "conflict" | "invalid" | "incompatible"
export type ThemeOperation = "save" | "activate"

function readFields(entry: RegisteredTheme, form: FormData) {
  const values: Record<string, unknown> = Object.create(null)
  const fields: Readonly<Record<string, SettingField>> =
    entry.kind === "defined" ? entry.definition.settings.fields : {}
  for (const [name, value] of form) {
    if (name === "theme" || name === "revision" || name.startsWith("$ACTION_"))
      continue
    if (!name.startsWith("setting:") || typeof value !== "string")
      throw new Error("INVALID_THEME_FIELD")
    const key = name.slice("setting:".length)
    if (Object.hasOwn(values, key)) throw new Error("DUPLICATE_THEME_FIELD")
    const field = fields[key]
    if (field?.kind === "visibility") {
      if (value !== "true" && value !== "false")
        throw new Error("INVALID_VISIBILITY")
      values[key] = value === "true"
    } else if (field?.kind === "image") {
      values[key] =
        value === ""
          ? null
          : value.startsWith("media:")
            ? { kind: "media", id: value.slice("media:".length) }
            : { kind: "asset", id: value }
    } else values[key] = value
  }
  return parseRegisteredSettings(entry, values)
}

export async function completeRevalidation(
  db: Db,
  revision: number,
  invalidate: () => Promise<unknown>
) {
  try {
    await invalidate()
    return (await acknowledgePresentation(db, revision))
      ? ("saved" as const)
      : ("savedPending" as const)
  } catch {
    return "savedPending" as const
  }
}

/** Called after the admin action authorizes the current request. */
export async function mutateTheme(
  db: Db,
  operation: ThemeOperation,
  form: FormData,
  invalidate: () => Promise<unknown>
): Promise<ThemeMutationResult> {
  const id = form.get("theme")
  const rawRevision = form.get("revision")
  if (
    !isThemeId(id) ||
    typeof rawRevision !== "string" ||
    !/^\d+$/.test(rawRevision) ||
    form.getAll("theme").length !== 1 ||
    form.getAll("revision").length !== 1
  )
    return "invalid"
  const revision = Number(rawRevision)
  if (!Number.isSafeInteger(revision)) return "invalid"
  let entry: RegisteredTheme
  try {
    entry = getRegisteredTheme(id)
  } catch {
    return "invalid"
  }
  const state = await readPresentation(db)
  if (state.revision !== revision) return "conflict"
  const hasSettings = Object.hasOwn(state.settings, id)
  let settings
  try {
    settings =
      operation === "save"
        ? readFields(entry, form)
        : parseRegisteredSettings(
            entry,
            hasSettings ? state.settings[id] : entry.defaultSettings
          )
  } catch {
    return "invalid"
  }
  if (operation === "activate" || state.activeTheme === id) {
    if (
      checkRegisteredThemeForSite(entry, themeSiteRequirements, settings).length
    )
      return "incompatible"
  }
  const change =
    operation === "save"
      ? { kind: "save" as const, settings }
      : {
          kind: "activate" as const,
          ...(hasSettings ? {} : { initialSettings: settings }),
        }
  const selected = Object.entries(settings).flatMap(([key, value]) =>
    typeof value === "object" && value?.kind === "media"
      ? [[key, value.id] as const]
      : []
  )
  const ids = mediaIds(settings)
  const changed =
    selected.length === 0
      ? await changePresentation(db, id, revision, change)
      : await db.client.withSession((session) =>
          session.withTransaction(
            async () => {
              if (entry.kind !== "defined") return "invalid" as const
              const media = new Map(
                (await readReadyMedia(db, ids, session)).map((item) => [
                  item._id,
                  item,
                ])
              )
              for (const [key, mediaId] of selected) {
                const item = media.get(mediaId)
                const field = entry.definition.settings.fields[key]
                if (
                  !item?.key ||
                  field?.kind !== "image" ||
                  !imageAssetFits(field, item)
                )
                  return "invalid" as const
              }
              // Touch referenced rows so a concurrent deletion must retry its reference check.
              await mediaRecords(db).updateMany(
                { _id: { $in: ids }, state: "ready" },
                {
                  $inc: { referenceRevision: 1 },
                },
                { session }
              )
              return changePresentation(db, id, revision, change, session)
            },
            { readPreference: "primary" }
          )
        )
  if (changed === "invalid") return "invalid"
  if (!changed) return "conflict"
  if (!changed.changedPublicView)
    return changed.revalidationPending ? "savedPending" : "saved"
  return completeRevalidation(db, changed.revision, invalidate)
}
