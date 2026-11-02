import type { ThemeManifest } from "@workspace/theme-contract"

export const manifest = {
  id: "studio",
  contractVersion: 2,
  messages: {
    ar: {
      name: "ستوديو",
      description: "تخطيط تحريري بعمود جانبي ومساحة عنوان واسعة.",
    },
    en: {
      name: "Studio",
      description:
        "An editorial layout with a side column and a spacious headline.",
    },
  },
} satisfies ThemeManifest
export const defaultSettings = { accent: "#087f5b" }
