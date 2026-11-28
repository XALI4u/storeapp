import { Suspense } from "react"
import { notFound, redirect } from "next/navigation"
import { hasLocale } from "@workspace/i18n"
import { getTranslations } from "@workspace/i18n/server"
import { siteHref } from "@/config/site"
import { getCustomer } from "@/features/auth/server"
import { checkoutReceiptHref } from "@/features/checkout/return-path"
import {
  parsePaymentReturn,
  readPaymentReturn,
} from "@/features/checkout/payment-return"
import { PaymentReturnForm } from "@/features/checkout/payment-return-form"
import { verifyPaymentReturn } from "@/features/checkout/return-actions"
import { locales, type Locale } from "@/i18n/config"
import { getPathname, Link } from "@/i18n/navigation"

export const metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
} as const

type Query = Record<string, string | string[] | undefined>

async function PaymentStatus({
  locale,
  searchParams,
}: {
  locale: Locale
  searchParams: Promise<Query>
}) {
  const query = await searchParams
  const payment = parsePaymentReturn(query.kind, query.reference)
  const t = await getTranslations({ locale, namespace: "PaymentReturn" })
  if (!payment) return <p role="status">{t("missing")}</p>
  const customer = await getCustomer()
  if (!customer)
    return (
      <div className="grid gap-3">
        <p>{t("signInRequired")}</p>
        <Link
          className="underline"
          href={siteHref({ pageId: "login", locale })}
        >
          {t("signIn")}
        </Link>
      </div>
    )
  const status = await readPaymentReturn(payment, customer.id)
  if (status === "missing") return <p role="status">{t("missing")}</p>
  if (
    payment.kind === "order" &&
    (status === "complete" ||
      (status === "expired" && query.view === "receipt"))
  )
    redirect(checkoutReceiptHref(locale, payment.reference))
  if (status === "complete") {
    redirect(
      getPathname({ locale, href: siteHref({ pageId: "account", locale }) })
    )
  }
  return (
    <div className="grid gap-5">
      {status === "expired" && payment.kind === "subscription" ? (
        <p role="status">{t("expired")}</p>
      ) : (
        <PaymentReturnForm
          verify={verifyPaymentReturn.bind(null, locale, payment)}
          labels={{
            checking: t("checking"),
            delayed: t("delayed"),
            expired: t("expired"),
            missing: t("missing"),
            retry: t("retry"),
          }}
        />
      )}
      <Link
        className="underline"
        href={siteHref({ pageId: "checkout", locale })}
      >
        {t("checkout")}
      </Link>
    </div>
  )
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<Query>
}) {
  const { locale } = await params
  if (!hasLocale(locales, locale)) notFound()
  const t = await getTranslations({ locale, namespace: "PaymentReturn" })
  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6">
          <Link
            className="text-sm font-medium hover:underline"
            href={siteHref({ pageId: "home", locale })}
          >
            {t("store")}
          </Link>
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-xl min-w-0 flex-1 content-start gap-5 px-4 py-8 sm:px-6 sm:py-14">
        <h1 className="text-2xl font-semibold sm:text-3xl">{t("result")}</h1>
        <Suspense fallback={<p role="status">{t("checking")}</p>}>
          <PaymentStatus locale={locale} searchParams={searchParams} />
        </Suspense>
      </main>
      <footer className="border-t">
        <div className="mx-auto flex max-w-7xl flex-wrap gap-4 px-4 py-5 text-sm sm:px-6">
          <Link href={siteHref({ pageId: "account", locale })}>
            {t("account")}
          </Link>
        </div>
      </footer>
    </div>
  )
}
