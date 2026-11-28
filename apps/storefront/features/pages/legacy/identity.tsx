import { Suspense } from "react"
import { getLocale, getTranslations } from "@workspace/i18n/server"
import { Link } from "@/i18n/navigation"
import { siteHref } from "@/config/site"
import {
  AuthScreen,
  AccountScreen,
} from "@/features/auth/components/auth-screen"
import { identityHeadings } from "@/config/routes"

// Built-in identity layout for themes that only implement Home.
export async function IdentityPage({
  pageId,
}: {
  pageId: keyof typeof identityHeadings
}) {
  const locale = await getLocale()
  const t = await getTranslations("Account")
  return (
    <main className="mx-auto grid min-h-svh max-w-md content-center gap-6 p-6">
      <Link href={siteHref({ pageId: "home", locale })}>{t("home")}</Link>
      <h1 className="text-2xl font-semibold">{t(identityHeadings[pageId])}</h1>
      <Suspense fallback={<SlotPending />}>
        {pageId === "account" ? (
          <AccountScreen />
        ) : (
          <AuthScreen mode={pageId} />
        )}
      </Suspense>
    </main>
  )
}

async function SlotPending() {
  const t = await getTranslations("Account")
  return (
    <span
      role="status"
      aria-label={t("loading")}
      className="inline-block size-4 animate-pulse rounded bg-muted"
    />
  )
}
