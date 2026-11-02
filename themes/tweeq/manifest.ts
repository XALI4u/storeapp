import type { ThemeManifest } from "@workspace/theme-contract"
export const manifest = {
  id: "tweeq",
  contractVersion: 2,
  messages: {
    ar: {
      name: "طويق",
      description:
        "مساحات رملية، تضاريس نحتية، وإيقاع تحريري هادئ. تصميم مستقل يدعم الاتجاهين.",
    },
    en: {
      name: "Tweeq",
      description:
        "Sand-toned space, sculptural landscapes and a quiet editorial rhythm. Designed for both reading directions.",
    },
  },
} satisfies ThemeManifest
export const defaultSettings = { accent: "#c0cc91" }
