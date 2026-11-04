import { Suspense, cache } from "react"
import { getLocale, getTranslations } from "@workspace/i18n/server"
import { getThemeEntry, themeCatalog } from "@workspace/themes/catalog"
import { parseThemeSettings } from "@workspace/theme-contract"
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@workspace/ui/components/card"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { getAdminAccess } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { redirect } from "@/i18n/navigation"
import { routes } from "@/config/routes"
import { getThemeState } from "../server"
import {
  ThemeForm,
  RevalidationForm,
  InitializeThemeForm,
  type ThemeLabels,
} from "./theme-form"

// Deduplicate within this RSC request only. Authorization never enters shared cache.
const getViewState = cache(async () => {
  const access = await getAdminAccess()
  if (access.status === "unauthenticated")
    redirect({ href: routes.login, locale: await getLocale() })
  if (access.status !== "authorized") return { status: "forbidden" } as const
  const state = await getThemeState()
  if (state.status === "ready") getThemeEntry(state.activeTheme)
  return state
})

async function getLabels(): Promise<ThemeLabels> {
  const t = await getTranslations("Themes")
  return {
    activate: t("activate"),
    pending: t("pending"),
    accent: t("accent"),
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

async function ThemeSettings({ id }: { id: string }) {
  const state = await getViewState()
  if (state.status !== "ready") return null
  const t = await getTranslations("Themes")
  const entry = getThemeEntry(id)
  const settings = parseThemeSettings(
    state.settings[id] ?? entry.defaultSettings
  )
  return (
    <div className="grid gap-4">
      {state.activeTheme === id && (
        <p className="text-sm font-medium">{t("active")}</p>
      )}
      <ThemeForm id={id} accent={settings.accent} labels={await getLabels()} />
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
      <div className="grid gap-4 lg:grid-cols-2">
        {themeCatalog.map(({ manifest }) => {
          const message = manifest.messages[locale]
          if (!message) throw new Error("THEME_LOCALE_NOT_SUPPORTED")
          return (
            <Card key={manifest.id}>
              <CardHeader>
                <CardTitle>{message.name}</CardTitle>
                <CardDescription>{message.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <Suspense fallback={<SettingsSkeleton />}>
                  <ThemeSettings id={manifest.id} />
                </Suspense>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </section>
  )
}
