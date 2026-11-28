import "server-only"
import type { ClientSession, Db } from "mongodb"
import type { ItemView } from "./items/contracts.ts"
import { VariantError } from "./variants/contracts.ts"
import type { createCommerceService } from "./variants/server.ts"
import {
  createInventoryOperations,
  InventoryError,
} from "../inventory/server.ts"
import { DEFAULT_PRICE_MARKET } from "../pricing/contracts.ts"
import type { createPricingService } from "../pricing/server.ts"

export async function initializeProductSale(
  db: Db,
  session: ClientSession,
  item: ItemView,
  input: {
    currency: string
    decimal: string
    sku: string | null
    quantity: string | null
    variantId?: string | null
  },
  commerce: ReturnType<typeof createCommerceService>,
  pricing: ReturnType<typeof createPricingService>
) {
  if (!session.inTransaction() || !item.editorMode)
    throw new VariantError("invalid")
  const subject = { itemId: item.id, variantId: input.variantId ?? null }
  if (item.editorMode === "ready") {
    if (input.quantity === null || !/^\d+$/.test(input.quantity))
      throw new InventoryError("invalid")
    await createInventoryOperations(db).setOnHand(
      subject,
      Number(input.quantity),
      null,
      session
    )
  } else if (input.quantity !== null) {
    throw new InventoryError("invalid")
  }
  if (!subject.variantId && input.sku !== null)
    await commerce.saveSimpleSku(item.id, 0, input.sku, session)
  const offer = await commerce.saveOffer(
    item.id,
    null,
    null,
    {
      variantId: subject.variantId,
      mode: item.editorMode,
      status: item.status,
      labels: Object.fromEntries(
        Object.entries(item.translations).map(([locale, text]) => [
          locale,
          text.name,
        ])
      ),
    },
    session
  )
  await pricing.save(
    null,
    null,
    {
      offerId: offer.id,
      marketId: DEFAULT_PRICE_MARKET,
      enabled: true,
      currency: input.currency,
      decimal: input.decimal,
    },
    session
  )
}
