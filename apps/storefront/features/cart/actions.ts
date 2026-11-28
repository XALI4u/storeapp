"use server"

import { hasLocale } from "@workspace/i18n"
import { refresh } from "next/cache"
import { CartError } from "@workspace/commerce/carts"
import type {
  CartMutation,
  CartResult,
  CartPresentation,
} from "@workspace/theme-contract/definition"
import { locales } from "@/i18n/config"
import { rememberMarket } from "@/features/markets/server"
import {
  cartService,
  cartPresentation,
  checkoutSimulationEnabled,
} from "./server"

export async function mutateCart(
  locale: string,
  raw: CartMutation
): Promise<CartResult> {
  if (
    !hasLocale(locales, locale) ||
    !raw ||
    typeof raw !== "object" ||
    Array.isArray(raw)
  )
    return { status: "invalid" }
  const fields = {
    add: ["kind", "offerId", "marketId", "currency", "quantity", "operationId"],
    quantity: ["kind", "offerId", "revision", "quantity"],
    remove: ["kind", "offerId", "revision"],
    market: ["kind", "marketId", "currency", "revision"],
  } as const
  if (
    typeof raw.kind !== "string" ||
    !Object.hasOwn(fields, raw.kind) ||
    Object.keys(raw).some(
      (key) => !(fields[raw.kind] as readonly string[]).includes(key)
    )
  )
    return { status: "invalid" }
  const service = cartService()
  try {
    switch (raw.kind) {
      case "add": {
        const { kind: _kind, ...input } = raw
        await service.add(locale, input)
        break
      }
      case "quantity":
        await service.setQuantity(raw.offerId, raw.revision, raw.quantity)
        break
      case "remove":
        await service.remove(raw.offerId, raw.revision)
        break
      case "market": {
        const changed = await service.changeMarket(
          locale,
          raw.revision,
          raw.marketId,
          raw.currency
        )
        await rememberMarket(changed.country, raw.currency)
        break
      }
    }
    refresh()
    return { status: "saved" }
  } catch (error) {
    if (error instanceof CartError && error.code === "conflict") refresh()
    return { status: error instanceof CartError ? error.code : "failed" }
  }
}
export async function readCart(
  locale: string,
  after: string | null,
  marketsAfter: string | null
): Promise<CartPresentation> {
  if (!hasLocale(locales, locale)) throw new Error("CART_UNAVAILABLE")
  try {
    return await cartPresentation(locale, after, marketsAfter)
  } catch {
    throw new Error("CART_UNAVAILABLE")
  }
}

export async function placeSimulatedOrder(
  locale: string,
  revision: number,
  destination: string
) {
  if (!hasLocale(locales, locale) || !checkoutSimulationEnabled())
    return { status: "unavailable" } as const
  try {
    const order = await cartService().simulateCheckout(
      locale,
      revision,
      destination
    )
    refresh()
    return { status: "created", id: order.id } as const
  } catch (error) {
    if (error instanceof CartError && error.code === "conflict") refresh()
    return {
      status: error instanceof CartError ? error.code : "failed",
    } as const
  }
}

export async function simulateThemeCheckout(
  ...args: Parameters<typeof placeSimulatedOrder>
): Promise<Awaited<ReturnType<NonNullable<import("@workspace/theme-contract/definition").CheckoutActions["simulate"]>>>> {
  const result = await placeSimulatedOrder(...args)
  return "id" in result && result.id
    ? { status: "created", id: result.id }
    : { status: "error", code: result.status }
}
