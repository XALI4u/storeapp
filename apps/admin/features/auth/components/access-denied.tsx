import { routes } from "@/config/routes"
import { getTranslations } from "@workspace/i18n/server"
import { buttonVariants } from "@workspace/ui/components/button"
import { SignOutButton } from "./sign-out-button"
import { SessionRefresh } from "./session-refresh"
import { getSessionRefreshInterval } from "../server"

export async function AccessDenied() {
  const t = await getTranslations("Auth")
  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <SessionRefresh intervalSeconds={getSessionRefreshInterval()} />
      <section
        className="grid w-full max-w-md gap-4"
        aria-labelledby="access-title"
      >
        <h1 id="access-title" className="text-xl font-semibold">
          {t("deniedTitle")}
        </h1>
        <p className="text-muted-foreground">{t("deniedDescription")}</p>
        <a href={routes.dashboard} className={buttonVariants()}>
          {t("checkAccess")}
        </a>
        <SignOutButton
          label={t("signOut")}
          pendingLabel={t("signingOut")}
          errorLabel={t("signOutUnavailable")}
        />
      </section>
    </main>
  )
}
