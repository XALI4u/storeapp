import { Suspense, cache } from "react"
import { getLocale, getTranslations } from "@workspace/i18n/server"
import {
  checkRegisteredThemeForSite,
  parseRegisteredSettings,
  registeredThemes,
  themeId,
  type RegisteredTheme,
} from "@workspace/themes/catalog"
import { themeSiteRequirements } from "@workspace/themes/site"
import {
  imageAssetFits,
  type SettingValue,
} from "@workspace/theme-contract/definition"
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@workspace/ui/components/card"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { Badge } from "@workspace/ui/components/badge"
import { getAdminAccess } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { redirect } from "@/i18n/navigation"
import { routes } from "@/config/routes"
import { localeInfo } from "@/i18n/config"
import { mediaLabels } from "@/features/media/messages"
import { getThemeState } from "../server"
import { themeCategoryOptions } from "../catalog"
import { ThemeBrowser } from "./theme-browser"
import {
  ThemeForm,
  RevalidationForm,
  InitializeThemeForm,
  type ThemeLabels,
  type ThemeField,
} from "./theme-form"

// Deduplicate within this RSC request only. Authorization never enters shared cache.
const getViewState = cache(async () => {
  const access = await getAdminAccess()
  if (access.status === "unauthenticated")
    redirect({ href: routes.login, locale: await getLocale() })
  if (access.status !== "authorized") return { status: "forbidden" } as const
  return getThemeState()
})

async function getLabels(): Promise<ThemeLabels> {
  const t = await getTranslations("Themes")
  return {
    activate: t("activate"),
    pending: t("pending"),
    save: t("save"),
    conflict: t("conflict"),
    invalid: t("invalid"),
    incompatible: t("incompatible"),
    saved: t("saved"),
    savedPending: t("savedPending"),
    failed: t("failed"),
    retry: t("retry"),
  }
}

function SettingsSkeleton() {
  return (
    <div className="grid gap-4" aria-hidden="true">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
    </div>
  )
}

async function ThemeSettings({ entry }: { entry: RegisteredTheme }) {
  const state = await getViewState()
  if (state.status !== "ready") return null
  const [t, locale, labels] = await Promise.all([
    getTranslations("Themes"),
    getLocale(),
    getLabels(),
  ])
  const id = themeId(entry)
  const active = state.activeTheme === id
  let settings: Readonly<Record<string, SettingValue>>
  try {
    settings = parseRegisteredSettings(
      entry,
      Object.hasOwn(state.settings, id)
        ? state.settings[id]
        : entry.defaultSettings
    )
  } catch {
    return <p role="status">{t("invalid")}</p>
  }
  const compatible = !checkRegisteredThemeForSite(
    entry,
    themeSiteRequirements,
    settings
  ).length
  const fields: ThemeField[] = []
  if (entry.kind === "legacy") {
    fields.push({
      kind: "color",
      key: "accent",
      label: t("accent"),
      value: String(settings.accent),
    })
  } else {
    const { definition } = entry
    const strings = definition.messages[locale]?.strings
    if (!strings) return <p role="status">{t("incompatible")}</p>
    for (const [key, field] of Object.entries(definition.settings.fields)) {
      const label = strings[field.labelKey]!
      const description = field.descriptionKey
        ? strings[field.descriptionKey]
        : undefined
      const value = settings[key]
      if (field.kind === "color") {
        fields.push({
          kind: "color",
          key,
          label,
          description,
          value: String(value),
        })
        continue
      }
      if (field.kind === "image") {
        const ref = value && typeof value === "object" ? value : null
        fields.push({
          kind: "image",
          key,
          label,
          description,
          constraints: {
            minWidth: field.minWidth,
            minHeight: field.minHeight,
            aspectRatio: field.aspectRatio,
          },
          labels: await mediaLabels(),
          direction: localeInfo[locale]!.direction,
          value: ref?.kind === "media" ? `media:${ref.id}` : (ref?.id ?? ""),
          selectedLabel: ref?.kind === "media" ? t("libraryImage") : undefined,
          options: [
            ...(!field.required ? [{ value: "", label: t("noImage") }] : []),
            ...Object.entries(definition.assets.images)
              .filter(([, asset]) => imageAssetFits(field, asset))
              .map(([id, asset]) => ({
                value: id,
                label: t("imageOption", {
                  id,
                  width: asset.width,
                  height: asset.height,
                }),
              })),
          ],
        })
        continue
      }
      const options =
        field.kind === "font"
          ? field.options.map((id) => ({
              value: id,
              label: strings[definition.assets.fonts[id]!.labelKey]!,
            }))
          : [
              { value: "true", label: t("visible") },
              { value: "false", label: t("hidden") },
            ]
      fields.push({
        kind: "choice",
        key,
        label,
        description,
        options,
        value: String(value),
      })
    }
  }
  return (
    <div className="grid gap-4">
      {active && <p className="text-sm font-medium">{t("active")}</p>}
      {!compatible && <p role="status">{t("incompatible")}</p>}
      {fields.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("noSettings")}</p>
      )}
      <ThemeForm
        id={id}
        revision={state.revision}
        fields={fields}
        active={active}
        compatible={compatible}
        labels={labels}
      />
    </div>
  )
}

async function ThemeStatus() {
  const state = await getViewState()
  if (state.status === "forbidden") return <AccessDenied />
  const t = await getTranslations("Themes")
  if (state.status === "initialization-required")
    return (
      <div className="grid gap-4">
        <p>{t("initializationRequired")}</p>
        <InitializeThemeForm
          label={t("initialize")}
          labels={await getLabels()}
        />
      </div>
    )
  return state.revalidationPending ? (
    <div className="grid gap-3">
      <p role="status">{t("savedPending")}</p>
      <RevalidationForm labels={await getLabels()} />
    </div>
  ) : null
}

export async function ThemesScreen() {
  const [t, locale] = await Promise.all([
    getTranslations("Themes"),
    getLocale(),
  ])
  return (
    <section className="grid gap-6" aria-labelledby="themes-title">
      <div>
        <h2 id="themes-title" className="text-xl font-semibold">
          {t("title")}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">{t("description")}</p>
      </div>
      <Suspense fallback={null}>
        <ThemeStatus />
      </Suspense>
      <ThemeBrowser
        categories={themeCategoryOptions(registeredThemes, locale)}
        labels={{
          category: t("category"),
          all: t("allCategories"),
          empty: t("emptyCategory"),
        }}
        items={registeredThemes.map((entry) => {
          const id = themeId(entry)
          const message = (
            entry.kind === "legacy" ? entry.manifest : entry.definition
          ).messages[locale]
          return {
            id,
            content: (
              <Card key={id}>
                <CardHeader>
                  <CardTitle>{message?.name ?? id}</CardTitle>
                  <CardDescription>
                    {message?.description ?? t("incompatible")}
                  </CardDescription>
                  {entry.kind === "defined" &&
                    message &&
                    entry.definition.categories.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {entry.definition.categories.map((category) => (
                          <Badge key={category.id} variant="secondary">
                            {
                              entry.definition.messages[locale]!.strings[
                                category.labelKey
                              ]
                            }
                          </Badge>
                        ))}
                      </div>
                    )}
                </CardHeader>
                <CardContent>
                  <Suspense fallback={<SettingsSkeleton />}>
                    <ThemeSettings entry={entry} />
                  </Suspense>
                </CardContent>
              </Card>
            ),
          }
        })}
      />
    </section>
  )
}
