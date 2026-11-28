import { cookies } from "next/headers"
import { hasLocale } from "@workspace/i18n"
import { DownloadList } from "@/features/checkout/download-list"
import { SubscriptionAccount } from "@/features/subscriptions/screen"
import { downloadPresentation } from "@/features/checkout/downloads"
import { locales } from "@/i18n/config"
import { getLocale, getTranslations } from "@workspace/i18n/server"
import {
  IdentityForm,
  type IdentityFormLabels,
} from "@workspace/ui/compositions/identity-form"
import { ActionForm } from "@workspace/ui/compositions/action-form"
import { buttonVariants } from "@workspace/ui/components/button"
import { CUSTOMER_SESSION_AUDIENCE } from "@workspace/auth/paths"
import { Link, redirect } from "@/i18n/navigation"
import { siteHref } from "@/config/site"
import { getAuthConfig } from "@/server/auth-config"
import { getCustomer, getCustomerAuth } from "../server"
import { authenticate, saveProfile, signOut } from "../actions"
import { SessionRefresh } from "./session-refresh"

async function formLabels(
  submit: "signIn" | "signUp" | "save"
): Promise<IdentityFormLabels> {
  const t = await getTranslations("Account")
  return {
    name: t("name"),
    email: t("email"),
    identifier: t("identifier"),
    username: t("username"),
    usernameHint: t("usernameHint"),
    password: t("password"),
    submit: t(submit),
    pending: t("pending"),
    saved: t("saved"),
    errors: {
      invalid: t("invalid"),
      rateLimited: t("rateLimited"),
      unavailable: t("unavailable"),
    },
  }
}
export async function AuthScreen({ mode }: { mode: "login" | "register" }) {
  const locale = await getLocale()
  if (await getCustomer())
    redirect({ href: siteHref({ pageId: "account", locale }), locale })
  const t = await getTranslations("Account")
  const lastMethod = (await cookies()).get(
    `${CUSTOMER_SESSION_AUDIENCE}.last-login-method`
  )?.value
  return (
    <div className="grid gap-5">
      <IdentityForm
        mode={mode}
        action={authenticate.bind(null, locale, mode)}
        labels={await formLabels(mode === "login" ? "signIn" : "signUp")}
        passwordPolicy={getAuthConfig().password}
      />
      {mode === "login" &&
        (lastMethod === "email" || lastMethod === "username") && (
          <p>{t("lastMethod", { method: t(lastMethod) })}</p>
        )}
      <Link
        href={
          mode === "login"
            ? siteHref({ pageId: "register", locale })
            : siteHref({ pageId: "login", locale })
        }
        className={buttonVariants({ variant: "outline" })}
      >
        {t(mode === "login" ? "signUp" : "signIn")}
      </Link>
    </div>
  )
}
export async function AccountScreen({
  refreshSession = true,
  downloadsBefore,
}: { refreshSession?: boolean; downloadsBefore?: unknown } = {}) {
  const locale = await getLocale(),
    t = await getTranslations("Account")
  const account = await getCustomer()
  if (!account)
    return redirect({ href: siteHref({ pageId: "login", locale }), locale })
  return (
    <div className="grid gap-6">
      <p dir="ltr">{account.email}</p>
      {hasLocale(locales, locale) && <SubscriptionAccount accountId={account.id} locale={locale} />}
      {hasLocale(locales, locale) && (
        <DownloadList
          data={await downloadPresentation(account.id, locale, {
            before: downloadsBefore,
          })}
        />
      )}
      <IdentityForm
        mode="profile"
        action={saveProfile.bind(null, locale)}
        initial={account}
        labels={await formLabels("save")}
      />
      <ActionForm
        action={signOut.bind(null, locale)}
        labels={{
          submit: t("signOut"),
          pending: t("pending"),
          saved: t("saved"),
          failed: t("unavailable"),
        }}
      />
      {refreshSession && (
        <SessionRefresh
          intervalSeconds={getCustomerAuth().sessionRefreshInterval}
        />
      )}
    </div>
  )
}
