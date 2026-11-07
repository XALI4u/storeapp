import { pageHref } from "./resolve.ts"
import type { CompiledSite, PageTarget } from "./types.ts"

/** Resource owners provide target-language parameters; null means unpublished. */
export function translatedPageHref(
  site: CompiledSite,
  current: PageTarget,
  locale: string,
  translatedParams: Readonly<Record<string, string>> | null
): string | null {
  if (translatedParams === null) return null
  return pageHref(site, { ...current, locale, params: translatedParams })
}
