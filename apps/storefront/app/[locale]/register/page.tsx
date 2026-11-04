import { Suspense } from "react"
import { getTranslations } from "@workspace/i18n/server"
import { Link } from "@/i18n/navigation"
import { routes } from "@/config/routes"
import {
  AuthScreen,
  AccountScreen,
} from "@/features/auth/components/auth-screen"
export default async function Page() {
  const t = await getTranslations("Account")
  return (
    <main className="mx-auto grid min-h-svh max-w-md content-center gap-6 p-6">
      <Link href={routes.home}>{t("home")}</Link>
      <h1 className="text-2xl font-semibold">{t("signUp")}</h1>
      <Suspense fallback={<p role="status">{t("loading")}</p>}>
        <AuthScreen mode="register" />
      </Suspense>
    </main>
  )
}
