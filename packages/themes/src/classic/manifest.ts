import type { ThemeManifest } from "@workspace/theme-contract"

export const manifest = {
  id: "classic",
  contractVersion: 2,
  messages: {
    ar: { name: "كلاسيك", description: "غلاف أفقي ومساحة محتوى مركزية." },
    en: {
      name: "Classic",
      description: "Horizontal navigation with a centered content area.",
    },
  },
} satisfies ThemeManifest
export const defaultSettings = { accent: "#6941c6" }
