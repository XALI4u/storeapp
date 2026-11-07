import {
  defineTheme,
  type PageDefinition,
} from "@workspace/theme-contract/definition"

const profile = { source: "store-profile", params: {} } as const
const description = { kind: "message", key: "welcome" } as const
const login = {
  layoutId: "identity",
  bindings: {},
  slots: { form: { source: "customer-login", params: {} } },
  metadata: { title: { kind: "message", key: "login" }, description },
} as const satisfies PageDefinition
const register = {
  ...login,
  slots: { form: { source: "customer-register", params: {} } },
  metadata: { title: { kind: "message", key: "register" }, description },
} as const
const account = {
  ...login,
  slots: { form: { source: "customer-account", params: {} } },
  metadata: { title: { kind: "message", key: "account" }, description },
} as const
const layout = {
  bindings: {},
  slots: {},
  mainClassName: "mx-auto w-full max-w-7xl px-6 py-12 sm:py-20",
  skipLinkClassName: "sr-only focus:not-sr-only",
  skipLinkLabelKey: "skip",
} as const

export const definition = defineTheme({
  id: "canvas",
  messages: {
    ar: {
      name: "لوحة",
      description: "واجهة تحريرية بصورة بارزة وتخطيط مستقل لصفحات الحساب.",
      strings: {
        general: "متعدد الاستخدامات",
        welcome: "أهلاً بك في متجرنا.",
        skip: "انتقل إلى المحتوى",
        login: "تسجيل الدخول",
        register: "إنشاء حساب",
        account: "حسابي",
        home: "العودة إلى المتجر",
        accent: "اللون البارز",
        typography: "خط الواجهة",
        sans: "بلا زوائد",
        serif: "خط كتابي",
        artwork: "صورة الواجهة",
        "artwork-description": "اختر رسماً مضمناً أو صورة من مكتبة الوسائط.",
        menu: "قائمة الحساب في الترويسة",
        children: "التصنيفات الفرعية",
        categories: "تصفح التصنيفات",
        "empty-categories": "لا توجد تصنيفات فرعية منشورة.",
        next: "المزيد من التصنيفات",
      },
    },
    en: {
      name: "Canvas",
      description:
        "An editorial storefront with a featured image and a separate layout for account pages.",
      strings: {
        general: "Multipurpose",
        welcome: "Welcome to our store.",
        skip: "Skip to content",
        login: "Sign in",
        register: "Create an account",
        account: "My account",
        home: "Back to the store",
        accent: "Accent color",
        typography: "Store typography",
        sans: "Sans serif",
        serif: "Book serif",
        artwork: "Featured image",
        "artwork-description":
          "Choose bundled artwork or an image from the media library.",
        menu: "Account menu in the header",
        children: "Subcategories",
        categories: "Browse categories",
        "empty-categories": "No published subcategories.",
        next: "More categories",
      },
    },
  },
  categories: [{ id: "multipurpose", labelKey: "general" }],
  settings: {
    fields: {
      accent: { kind: "color", default: "#b45332", labelKey: "accent" },
      typography: {
        kind: "font",
        default: "sans",
        options: ["sans", "serif"],
        labelKey: "typography",
      },
      artwork: {
        kind: "image",
        default: { kind: "asset", id: "terracotta" },
        required: false,
        alt: { kind: "decorative" },
        labelKey: "artwork",
        descriptionKey: "artwork-description",
      },
      "show-menu": {
        kind: "visibility",
        default: true,
        component: "customer-menu",
        labelKey: "menu",
      },
    },
  },
  pages: {
    home: {
      layoutId: "editorial",
      bindings: {
        profile,
        categories: {
          source: "category-list",
          params: { parent: "root", pageId: "category", cursorQuery: "after" },
        },
      },
      slots: {},
      metadata: {
        title: { kind: "data", binding: "profile", field: "name" },
        description,
      },
    },
    category: {
      layoutId: "editorial",
      bindings: {
        category: { source: "category", params: {} },
        children: {
          source: "category-list",
          params: {
            parent: "current",
            pageId: "category",
            cursorQuery: "after",
          },
        },
      },
      slots: {},
      metadata: {
        title: { kind: "data", binding: "category", field: "name" },
        description,
      },
    },
    login,
    register,
    account,
  },
  layouts: {
    editorial: {
      ...layout,
      slots: {
        menu: { source: "customer-menu", params: {}, visibility: "show-menu" },
      },
    },
    identity: {
      ...layout,
      mainClassName: "mx-auto w-full max-w-xl px-6 py-12 sm:py-20",
    },
  },
  assets: {
    images: {
      terracotta: {
        src: "/theme-assets/canvas/terracotta.svg",
        width: 720,
        height: 600,
      },
      lagoon: {
        src: "/theme-assets/canvas/lagoon.svg",
        width: 720,
        height: 600,
      },
    },
    fonts: {
      sans: { labelKey: "sans", locales: ["ar", "en"] },
      serif: { labelKey: "serif", locales: ["ar", "en"] },
    },
  },
} as const)
