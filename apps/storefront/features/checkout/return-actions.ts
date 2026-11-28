"use server"

import { redirect, RedirectType } from "next/navigation"
import { hasLocale } from "@workspace/i18n"
import { locales } from "@/i18n/config"
import { getCustomer } from "@/features/auth/server"
import { getPathname } from "@/i18n/navigation"
import { siteHref } from "@/config/site"
import {
  parsePaymentReturn,
  readPaymentReturn,
  reconcilePaymentReturn,
  type PaymentReturn,
} from "./payment-return"
import { checkoutReceiptHref } from "./return-path"

export async function checkMoyasarFailure(reference: string) {
  const payment = parsePaymentReturn("order", reference)
  const customer = payment && (await getCustomer())
  if (!payment || !customer) return false
  try {
    await reconcilePaymentReturn(payment, customer.id)
    const status = await readPaymentReturn(payment, customer.id)
    return status === "complete" || status === "expired"
  } catch {
    return false
  }
}

export async function verifyPaymentReturn(
  locale: string,
  input: PaymentReturn,
  _previous: string
) {
  if (!hasLocale(locales, locale)) return "missing"
  const payment = parsePaymentReturn(input?.kind, input?.reference)
  const customer = payment && (await getCustomer())
  if (!payment || !customer) return "missing"
  let status
  try {
    status = await readPaymentReturn(payment, customer.id)
    if (
      status === "pending" ||
      (status === "expired" && payment.kind === "order")
    ) {
      await reconcilePaymentReturn(payment, customer.id)
      status = await readPaymentReturn(payment, customer.id)
    }
  } catch {
    return "delayed"
  }
  if (
    payment.kind === "order" &&
    (status === "complete" || status === "expired")
  )
    redirect(
      checkoutReceiptHref(locale, payment.reference),
      RedirectType.replace
    )
  if (status === "complete")
    redirect(
      getPathname({ locale, href: siteHref({ pageId: "account", locale }) }),
      RedirectType.replace
    )
  return status === "pending" ? "delayed" : status
}
