import { getTranslations } from "@workspace/i18n/server"
import { loadRegisteredTheme } from "@workspace/themes/server"
import type {
  RequestSlot,
  ViewContext,
} from "@workspace/theme-contract/definition"
import { getCustomer, getCustomerAuth } from "@/features/auth/server"
import { authenticate, saveProfile, signOut } from "@/features/auth/actions"
import {
  AuthScreen,
  AccountScreen,
} from "@/features/auth/components/auth-screen"
import { CustomerMenu } from "@/features/auth/components/customer-menu"
import { SessionRefresh } from "@/features/auth/components/session-refresh"
import { redirect } from "@/i18n/navigation"
import { siteHref } from "@/config/site"
import type { Locale } from "@/i18n/config"

export async function SlotPending() {
  const t = await getTranslations("Account")
  return (
    <span
      role="status"
      aria-label={t("loading")}
      className="inline-block size-4 animate-pulse rounded bg-muted"
    />
  )
}

export async function SessionMaintenance() {
  if (!(await getCustomer())) return null
  return (
    <SessionRefresh
      intervalSeconds={getCustomerAuth().sessionRefreshInterval}
    />
  )
}

export async function ThemeRequestSlot({
  descriptor,
  themeId,
  context,
}: {
  descriptor: RequestSlot
  themeId: string
  context: Pick<ViewContext, "settings" | "messages" | "direction"> & {
    locale: Locale
  }
}) {
  // This component is only executed inside the request Suspense boundary.
  if (!descriptor.renderer) {
    switch (descriptor.source) {
      case "customer-menu":
        return <CustomerMenu refreshSession={false} />
      case "customer-account":
        return <AccountScreen refreshSession={false} />
      case "customer-login":
        return <AuthScreen mode="login" />
      case "customer-register":
        return <AuthScreen mode="register" />
    }
  }
  const loaded = await loadRegisteredTheme(themeId)
  if (loaded.kind !== "defined") throw new Error("DEFINED_THEME_REQUIRED")
  const fragment = loaded.theme.fragments[descriptor.renderer]
  if (!fragment || fragment.source !== descriptor.source)
    throw new Error("INVALID_REQUEST_FRAGMENT")
  const customer = await getCustomer()
  const { locale } = context
  switch (fragment.source) {
    case "customer-menu": {
      const Render = fragment.render
      return (
        <Render
          {...context}
          data={
            customer
              ? { status: "authenticated", name: customer.name }
              : { status: "guest" }
          }
          actions={{}}
        />
      )
    }
    case "customer-account": {
      if (!customer)
        return redirect({ locale, href: siteHref({ pageId: "login", locale }) })
      const Render = fragment.render
      return (
        <Render
          {...context}
          data={{
            name: customer.name,
            email: customer.email,
            username: customer.username ?? null,
          }}
          actions={{
            saveProfile: saveProfile.bind(null, locale),
            signOut: signOut.bind(null, locale),
          }}
        />
      )
    }
    case "customer-login": {
      if (customer)
        return redirect({
          locale,
          href: siteHref({ pageId: "account", locale }),
        })
      const Render = fragment.render
      return (
        <Render
          {...context}
          data={{ mode: "login" }}
          actions={{ authenticate: authenticate.bind(null, locale, "login") }}
        />
      )
    }
    case "customer-register": {
      if (customer)
        return redirect({
          locale,
          href: siteHref({ pageId: "account", locale }),
        })
      const Render = fragment.render
      return (
        <Render
          {...context}
          data={{ mode: "register" }}
          actions={{
            authenticate: authenticate.bind(null, locale, "register"),
          }}
        />
      )
    }
  }
}
