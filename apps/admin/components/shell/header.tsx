import { Suspense } from "react"
import { useTranslations } from "@workspace/i18n"
import { LocaleSwitcher } from "@/components/locale-switcher"
import { ThemeSwitcher } from "@/components/theme-switcher"
import { SidebarToggle } from "./sidebar-toggle"
import { HugeiconsIcon } from "@hugeicons/react"
import { DashboardSquare01Icon } from "@hugeicons/core-free-icons"
import { SignOutButton } from "@/features/auth/components/sign-out-button"

export function Header() {
  const t = useTranslations("AdminShell")
  const auth = useTranslations("Auth")
  return (
    <header className="sticky top-0 z-20 border-b-(length:--border-width) border-input bg-card">
      <div className="flex min-h-14 w-full flex-wrap items-center justify-between gap-4 px-5 py-2">
        <div className="flex items-center gap-3">
          <SidebarToggle location="header" />
          <HugeiconsIcon
            icon={DashboardSquare01Icon}
            className="size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <h1 className="text-sm font-semibold">{t("title")}</h1>
        </div>
        <div
          className="flex flex-wrap items-end gap-4"
          role="group"
          aria-label={t("preferences")}
        >
          <div className="w-32 [&_[data-slot=field-label]]:sr-only">
            <Suspense>
              <LocaleSwitcher />
            </Suspense>
          </div>
          <ThemeSwitcher />
          <SignOutButton
            label={auth("signOut")}
            pendingLabel={auth("signingOut")}
            errorLabel={auth("signOutUnavailable")}
          />
        </div>
      </div>
    </header>
  )
}
