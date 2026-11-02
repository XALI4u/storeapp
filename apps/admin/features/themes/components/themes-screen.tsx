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
import { getAdminAccess } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { AdminShell } from "@/components/shell/shell"
import { redirect } from "@/i18n/navigation"
import { routes } from "@/config/routes"
import { getThemeState } from "../server"
import {
  ThemeForm,
  RevalidationForm,
  InitializeThemeForm,
  type ThemeLabels,
} from "./theme-form"
export async function ThemesScreen() {
  const access = await getAdminAccess()
  const locale = await getLocale()
  if (access.status === "unauthenticated")
    redirect({ href: routes.login, locale })
  if (access.status !== "authorized") return <AccessDenied />
  const t = await getTranslations("Themes")
  const state = await getThemeState()
  const labels: ThemeLabels = {
    activate: t("activate"),
    pending: t("pending"),
    accent: t("accent"),
    saved: t("saved"),
    savedPending: t("savedPending"),
    failed: t("failed"),
    retry: t("retry"),
  }
  if (state.status === "initialization-required")
    return (
      <AdminShell>
        <section className="grid gap-6">
          <h2 className="text-xl font-semibold">{t("title")}</h2>
          <p>{t("initializationRequired")}</p>
          <InitializeThemeForm label={t("initialize")} labels={labels} />
        </section>
      </AdminShell>
    )
  getThemeEntry(state.activeTheme)
  return (
    <AdminShell>
      <section className="grid gap-6">
        <div>
          <h2 className="text-xl font-semibold">{t("title")}</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("description")}
          </p>
        </div>
        {state.revalidationPending && <p role="status">{t("savedPending")}</p>}
        <div className="grid gap-4 lg:grid-cols-2">
          {themeCatalog.map(({ manifest, defaultSettings }) => {
            const message = manifest.messages[locale]
            if (!message) throw new Error("THEME_LOCALE_NOT_SUPPORTED")
            const settings = parseThemeSettings(
              state.settings[manifest.id] ?? defaultSettings
            )
            return (
              <Card key={manifest.id}>
                <CardHeader>
                  <CardTitle>
                    {message.name}
                    {state.activeTheme === manifest.id
                      ? ` · ${t("active")}`
                      : ""}
                  </CardTitle>
                  <CardDescription>{message.description}</CardDescription>
                </CardHeader>
                <CardContent>
                  <ThemeForm
                    id={manifest.id}
                    accent={settings.accent}
                    labels={labels}
                  />
                </CardContent>
              </Card>
            )
          })}
        </div>
        <RevalidationForm labels={labels} />
      </section>
    </AdminShell>
  )
}
