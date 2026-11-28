"use server"
import { getCommerceService } from "./server"
import { revalidatePath } from "next/cache"
import { routes } from "@/config/routes"
import { headers } from "next/headers"
import { CAPABILITIES as C } from "@workspace/auth/access"
import {
  checkBlueprint,
  libraryLocale,
  listBlueprints,
  saveBlueprint,
} from "@workspace/commerce/catalog/variants/library"
import { VariantError } from "@workspace/commerce/catalog/variants"
import { connectDatabase } from "@workspace/database/server"
import { storefrontLocales } from "@workspace/themes/site"
import { getAuthConfig } from "@/server/auth-config"
import { getAdminAuth } from "@/features/auth/server"

async function database(write: boolean) {
  const access = await getAdminAuth().getAccess(
    await headers(),
    write ? [C.catalogRead, C.catalogWrite] : [C.catalogRead]
  )
  if (access.status !== "authorized") throw new VariantError("forbidden")
  return (await connectDatabase(getAuthConfig().database)).db
}
export async function browseBlueprints(after: string | null) {
  try {
    const db = await database(false)
    const [entries, defaultLocale] = await Promise.all([
      listBlueprints(db, after),
      libraryLocale(db, storefrontLocales),
    ])
    return { ok: true as const, page: { ...entries, defaultLocale } }
  } catch {
    return { ok: false as const }
  }
}
export async function checkProductOptions(raw: unknown, itemId?: string) {
  try {
    await checkBlueprint(await database(true), storefrontLocales, raw, itemId)
    return { ok: true as const }
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof VariantError ? error.code : ("failed" as const),
    }
  }
}
export async function storeBlueprint(raw: unknown) {
  try {
    const entry = await saveBlueprint(
      await database(true),
      storefrontLocales,
      raw
    )
    revalidatePath(routes.variants)
    return { ok: true as const, entry }
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof VariantError ? error.code : ("failed" as const),
    }
  }
}

export async function storeProductGroup(
  itemId: string,
  group: { id: string; labels: Record<string, string> }
) {
  try {
    const db = await database(true)
    const service = getCommerceService()
    const values = []
    let after: string | null = null
    do {
      const page = await service.options(itemId, group.id, after)
      values.push(...page.items.map((value) => value.labels))
      after = page.next
    } while (after)
    await saveBlueprint(db, storefrontLocales, {
      groups: [{ labels: group.labels, values, selected: null }],
    })
    revalidatePath(routes.variants)
    return { ok: true as const }
  } catch {
    return { ok: false as const }
  }
}
