// App-owned language support: keep this aligned with this app's catalogs.
export const locales = ["ar", "en"] as const

export type Locale = (typeof locales)[number]

export const defaultLocale: Locale = "ar"
export const localeCookieName = "admin-locale"

export const localeInfo = {
  ar: { label: "العربية", direction: "rtl" },
  en: { label: "English", direction: "ltr" },
} as const satisfies Record<Locale, { label: string; direction: "rtl" | "ltr" }>

export const localeOptions = locales.map((value) => ({
  value,
  label: localeInfo[value].label,
}))
