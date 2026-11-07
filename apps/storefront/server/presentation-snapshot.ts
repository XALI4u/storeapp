import { parseThemeSettings } from "@workspace/theme-contract"
import { parseSettings } from "@workspace/theme-contract/definition"
import type { RegisteredTheme } from "@workspace/themes/catalog"

/** Read-only adapter. It never creates defaults or migrates stored values. */
export function presentationSnapshot(
  entry: RegisteredTheme,
  stored: unknown,
  store: { name: string },
  revision: number
) {
  if (entry.kind === "legacy")
    return {
      status: "ready" as const,
      kind: "legacy" as const,
      store,
      revision,
      themeId: entry.manifest.id,
      settings: parseThemeSettings(stored),
    }
  return {
    status: "ready" as const,
    kind: "defined" as const,
    store,
    revision,
    themeId: entry.definition.id,
    settings: parseSettings(entry.definition, stored),
  }
}
