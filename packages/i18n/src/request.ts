import type { Locale } from "next-intl"
import type { RequestConfig } from "next-intl/server"

export type RequestConfigOptions<Locales extends readonly Locale[]> = {
  locales: Locales
  // Root parameter names are generated per Next.js app.
  getLocale: () => string | undefined | Promise<string | undefined>
  getConfig: (
    locale: Locales[number]
  ) => Omit<RequestConfig, "locale"> | Promise<Omit<RequestConfig, "locale">>
}

// Keep request policy testable without emulating React Server Component boundaries.
export function createRequestHandler<const Locales extends readonly Locale[]>(
  { locales, getLocale, getConfig }: RequestConfigOptions<Locales>,
  onInvalidLocale: () => never
): (params: { locale?: string }) => Promise<RequestConfig> {
  return async ({ locale }: { locale?: string }) => {
    const requestedLocale = locale ?? (await getLocale())
    const selectedLocale = locales.find((value) => value === requestedLocale)

    if (selectedLocale === undefined) {
      return onInvalidLocale()
    }

    return {
      ...(await getConfig(selectedLocale)),
      locale: selectedLocale,
    }
  }
}
