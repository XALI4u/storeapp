import {
  marketContext,
  marketPage,
  storePricingContext,
} from "@/features/markets/server"
import {
  saveMarketPreference,
  browseMarketPreferences,
} from "@/features/markets/actions"
import { isMarketId } from "@workspace/commerce/markets/server"
import type { PageSearchParams } from "./public-data"
import { loadRegisteredTheme } from "@workspace/themes/server"
import type {
  RequestSlot,
  ViewContext,
} from "@workspace/theme-contract/definition"
import { getAuthConfig } from "@/server/auth-config"
import { getCustomer, getCustomerAuth } from "@/features/auth/server"
import { authenticate, saveProfile, signOut } from "@/features/auth/actions"
import { SessionRefresh } from "@/features/auth/components/session-refresh"
import { redirect } from "@/i18n/navigation"
import { siteHref } from "@/config/site"
import type { Locale } from "@/i18n/config"
import { checkoutPresentation } from "@/features/checkout/presentation"
import { cartPresentation } from "@/features/cart/server"
import { mutateCart, readCart } from "@/features/cart/actions"
import { hostedQuery, moyasarQuery } from "@/features/checkout/sandbox"
import {
  downloadPresentation,
  downloadsQuery,
} from "@/features/checkout/downloads"
import {
  manageSubscription,
  resumeSubscriptionPayment,
  startSelectedSubscription,
  startSubscription,
} from "@/features/subscriptions/actions"
import {
  subscriptionAccountView,
  subscriptionCheckoutView,
} from "@/features/subscriptions/server"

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
    const [page, pricing] = await Promise.all([
      marketPage(locale),
      storePricingContext(),
    ])
    const queryKeys = marketKeys.flatMap(({ market, currency, cursor }) =>
      [market, currency, cursor].filter(
        (key): key is string => key !== undefined
      )
    )
    return {
      data: {
        ...current,
        choices: page.items,
        next: page.next,
        baseCurrency: pricing?.currency ?? null,
        queryKeys,
      },
      actions: {
        save: saveMarketPreference.bind(null, locale),
        browse: browseMarketPreferences.bind(null, locale),
      },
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
    case "subscription-checkout": {
      const Render = fragment.render
      const { first, data } = await subscriptionCheckoutView(
        locale,
        customer?.id
      )
      return (
        <Render
          {...context}
          data={data}
          actions={{
            begin: startSubscription.bind(null, locale, first),
            beginPlan: startSelectedSubscription.bind(null, locale),
          }}
        />
      )
    }
    case "customer-checkout": {
      const Render = fragment.render
      const query = await searchParams
      const presentation = await checkoutPresentation(
        locale,
        query?.[hostedQuery] ?? query?.[moyasarQuery]
      )
      return <Render {...context} {...presentation} />
    }
    case "customer-cart": {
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
            subscriptions: await subscriptionAccountView(customer.id, locale),
            downloads: await downloadPresentation(customer.id, locale, {
              before: (await searchParams)?.[downloadsQuery],
            }),
          }}
          actions={{
            saveProfile: saveProfile.bind(null, locale),
            signOut: signOut.bind(null, locale),
            manageSubscription: manageSubscription.bind(null, locale),
            resumeSubscription: resumeSubscriptionPayment,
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
          data={{ mode: "login", passwordPolicy: getAuthConfig().password }}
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
          data={{ mode: "register", passwordPolicy: getAuthConfig().password }}
          actions={{
            authenticate: authenticate.bind(null, locale, "register"),
          }}
        />
      )
    }
  }
}
