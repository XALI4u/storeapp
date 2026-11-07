import { storefrontLocales as locales } from "@workspace/themes/storefront-policy"
export { locales }

export type Locale = (typeof locales)[number]

export const defaultLocale: Locale = "ar"
export const localeCookieName = "storefront-locale"

export const localeInfo = {
  ar: { label: "العربية", direction: "rtl" },
  en: { label: "English", direction: "ltr" },
} as const satisfies Record<Locale, { label: string; direction: "rtl" | "ltr" }>
