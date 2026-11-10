import { getTranslations } from "@workspace/i18n/server"
import type { Locale } from "@/i18n/config"
import { cartPresentation, checkoutSimulationEnabled } from "./server"
import { mutateCart, readCart, placeSimulatedOrder } from "./actions"
import { CartEditor } from "./editor"

export async function CartScreen({
  locale,
  reviewOnly = false,
}: {
  locale: Locale
  reviewOnly?: boolean
}) {
  const t = await getTranslations({ locale, namespace: "Cart" })
  const keys = [
    "cart",
    "checkout",
    "signIn",
    "guest",
    "empty",
    "quantity",
    "remove",
    "unauthenticated",
    "invalid",
    "conflict",
    "unavailable",
    "marketConflict",
    "notInitialized",
    "failed",
    "next",
    "firstPage",
    "retry",
    "increase",
    "decrease",
    "subtotal",
    "approximate",
    "reviewNotice",
    "simulationNotice",
    "deliveryAddress",
    "placeSimulation",
    "orderPlaced",
    "unavailableLines",
  ] as const
  const messages = Object.fromEntries(keys.map((key) => [key, t(key)]))
  return (
    <CartEditor
      locale={locale}
      initial={await cartPresentation(locale)}
      actions={{
        mutate: mutateCart.bind(null, locale),
        read: readCart.bind(null, locale),
      }}
      messages={messages}
      reviewOnly={reviewOnly}
      simulate={
        reviewOnly && checkoutSimulationEnabled()
          ? placeSimulatedOrder.bind(null, locale)
          : undefined
      }
    />
  )
}
