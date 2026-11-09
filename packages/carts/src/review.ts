import "server-only"
import { moneyFromMinor, type Money } from "@workspace/money"
import { CartError } from "./contracts.ts"
import type { createCartService } from "./server.ts"
/** Review-only contract: this API cannot create orders or accept payment. */
export async function reviewCart(
  service: ReturnType<typeof createCartService>,
  locale: string
) {
  let after: string | null = null,
    revision: number | null = null,
    total = 0n,
    lineCount = 0,
    unavailable = 0,
    currency: string | null = null,
    scale: number | null = null
  do {
    const page = await service.get(locale, after)
    if (revision !== null && revision !== page.revision)
      throw new CartError("conflict")
    revision = page.revision
    currency = page.currency
    for (const line of page.lines) {
      lineCount++
      if (!line.available || !line.line) {
        unavailable++
        continue
      }
      if (scale !== null && scale !== line.line.scale)
        throw new CartError("unavailable")
      scale = line.line.scale
      total += BigInt(line.line.minor)
    }
    after = page.next
  } while (after)
  const latest = await service.get(locale)
  if (latest.revision !== revision) throw new CartError("conflict")
  let subtotal: Money | null = null
  if (lineCount && currency && scale !== null && !unavailable)
    subtotal = moneyFromMinor(total.toString(), currency, scale)
  return {
    revision: revision ?? 0,
    lineCount,
    unavailableCount: unavailable,
    subtotal,
    purchaseAvailable: false as const,
  }
}
