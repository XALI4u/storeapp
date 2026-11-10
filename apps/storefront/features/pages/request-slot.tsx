import {
  marketContext,
  marketPage,
  storePricingContext,
} from "@/features/markets/server"
import {
  saveMarketPreference,
  browseMarketPreferences,
} from "@/features/markets/actions"
import { MarketSelector } from "@/features/markets/selector"
import { isMarketId } from "@workspace/markets/server"
import type { PageSearchParams } from "./public-data"
import { getTranslations } from "@workspace/i18n/server"
import { loadRegisteredTheme } from "@workspace/themes/server"
import type {
  RequestSlot,
  RequestSource,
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
import { CartScreen } from "@/features/cart/screen"
import { cartPresentation } from "@/features/cart/server"
import { mutateCart, readCart } from "@/features/cart/actions"

export async function SlotPending({ source }: { source?: RequestSource }) {
  const t = await getTranslations("Account")
  if (source === "customer-cart" || source === "customer-checkout")
    return (
      <div
        role="status"
        aria-label={t("loading")}
        className="grid animate-pulse gap-4"
      >
        <div className="h-9 rounded-md bg-muted" />
        <div className="h-40 rounded-lg bg-muted" />
        <div className="h-40 rounded-lg bg-muted" />
      </div>
    )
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
  marketKeys = [],
  searchParams,
}: {
  marketKeys?: readonly { market: string; currency?: string; cursor?: string }[]
  searchParams?: PageSearchParams
  descriptor: RequestSlot
  themeId: string
  context: Pick<ViewContext, "settings" | "messages" | "direction"> & {
    locale: Locale
  }
}) {
  const { locale } = context
  async function marketSlot() {
    const query = await searchParams
    const keys = marketKeys[0]
    const market = keys ? query?.[keys.market] : null
    const currency = keys?.currency ? query?.[keys.currency] : null
    const current = await marketContext(
      locale,
      isMarketId(market) ? market : null,
      typeof currency === "string" ? currency : null
    )
    const page = await marketPage(locale)
    return {
      data: { ...current, choices: page.items, next: page.next },
      actions: {
        save: saveMarketPreference.bind(null, locale),
        browse: browseMarketPreferences.bind(null, locale),
      },
    }
  }
  // This component is only executed inside the request Suspense boundary.
  if (!descriptor.renderer) {
    switch (descriptor.source) {
      case "market-selector": {
        const t = await getTranslations({ locale, namespace: "MarketSelector" })
        const selection = await marketSlot()
        const keys = [
          "choose",
          "country",
          "currency",
          "save",
          "pending",
          "error",
          "more",
          "empty",
        ] as const
        return (
          <MarketSelector
            key={`${locale}:${selection.data.market?.id ?? ""}:${selection.data.currency ?? ""}`}
            {...selection}
            baseCurrency={(await storePricingContext())?.currency ?? null}
            locale={locale}
            labels={
              Object.fromEntries(keys.map((key) => [key, t(key)])) as Record<
                (typeof keys)[number],
                string
              >
            }
            queryKeys={marketKeys.flatMap(({ market, currency, cursor }) => [
              market,
              ...(currency ? [currency] : []),
              ...(cursor ? [cursor] : []),
            ])}
          />
        )
      }
      case "customer-cart":
      case "customer-checkout":
        return (
          <CartScreen
            locale={context.locale}
            reviewOnly={descriptor.source === "customer-checkout"}
          />
        )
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
  if (fragment.source === "market-selector") {
    const Render = fragment.render
    return <Render {...context} {...await marketSlot()} />
  }
  const customer = await getCustomer()
  switch (fragment.source) {
    case "customer-cart":
    case "customer-checkout": {
      const Render = fragment.render
      return (
        <Render
          {...context}
          data={await cartPresentation(locale)}
          actions={{
            mutate: mutateCart.bind(null, locale),
            read: readCart.bind(null, locale),
          }}
        />
      )
    }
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
