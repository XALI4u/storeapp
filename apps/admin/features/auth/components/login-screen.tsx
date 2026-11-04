import { routes } from "@/config/routes"
import { getLocale, getTranslations } from "@workspace/i18n/server"
import { redirect } from "@/i18n/navigation"
import { getAdminAccess } from "@/features/auth/server"
import { LoginForm } from "@/features/auth/components/login-form"
import { cookies } from "next/headers"
import { ADMIN_SESSION_AUDIENCE } from "@workspace/auth/paths"

export async function LoginScreen() {
  const access = await getAdminAccess()
  if (access.status !== "unauthenticated")
    redirect({ href: routes.dashboard, locale: await getLocale() })
  const t = await getTranslations("Auth")
  const lastMethod = (await cookies()).get(
    `${ADMIN_SESSION_AUDIENCE}.last-login-method`
  )?.value
  return (
    <section
      className="grid w-full max-w-sm gap-6"
      aria-labelledby="login-title"
    >
      <div className="grid gap-2">
        <h1 id="login-title" className="text-2xl font-semibold">
          {t("title")}
        </h1>
        <p className="text-muted-foreground">{t("description")}</p>
      </div>
      <LoginForm
        labels={{
          email: t("identifier"),
          password: t("password"),
          submit: t("submit"),
          pending: t("pending"),
          invalid: t("invalid"),
          rateLimited: t("rateLimited"),
          unavailable: t("unavailable"),
        }}
      />
      {(lastMethod === "email" || lastMethod === "username") && (
        <p className="text-sm text-muted-foreground">
          {t("lastMethod", {
            method: lastMethod === "email" ? t("email") : t("username"),
          })}
        </p>
      )}
    </section>
  )
}
