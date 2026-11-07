import { defineTheme } from "@workspace/theme-contract/definition"

const description = { kind: "message", key: "welcome" } as const

export const definition = defineTheme({
  id: "tweeq",
  messages: {
    ar: {
      name: "طويق",
      description: "مساحات رملية وتصميم مستقل يدعم الاتجاهين.",
      strings: {
        general: "متعدد الاستخدامات",
        accent: "اللون البارز",
        skip: "انتقل إلى المحتوى",
        login: "تسجيل الدخول",
        register: "إنشاء حساب",
        account: "حسابي",
        categories: "تصفح التصنيفات",
        children: "التصنيفات الفرعية",
        empty: "لا توجد تصنيفات منشورة هنا حتى الآن.",
        next: "المزيد",
        home: "الرئيسية",
        welcome: "اكتشف ما يناسبك في متجرنا.",
      },
    },
    en: {
      name: "Tweeq",
      description: "Sand-toned space, designed for both reading directions.",
      strings: {
        general: "Multipurpose",
        accent: "Accent color",
        skip: "Skip to content",
        login: "Sign in",
        register: "Create account",
        account: "My account",
        categories: "Browse categories",
        children: "Subcategories",
        empty: "No published categories here yet.",
        next: "More",
        home: "Home",
        welcome: "Discover what suits you in our store.",
      },
    },
  },
  categories: [{ id: "multipurpose", labelKey: "general" }],
  settings: {
    fields: {
      accent: { kind: "color", default: "#c0cc91", labelKey: "accent" },
    },
  },
  layouts: {
    default: {
      bindings: {},
      slots: { menu: { source: "customer-menu", params: {} } },
      mainClassName:
        "mx-auto max-w-[100rem] px-4 pb-6 pt-4 outline-none md:px-10 md:pb-10 md:pt-6",
      skipLinkClassName:
        "sr-only focus:not-sr-only focus:fixed focus:start-6 focus:top-6 focus:z-50 focus:rounded-full focus:bg-[var(--tweeq-paper)] focus:px-6 focus:py-3",
      skipLinkLabelKey: "skip",
    },
  },
  pages: {
    home: {
      layoutId: "default",
      bindings: {
        profile: { source: "store-profile", params: {} },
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
      layoutId: "default",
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
    login: {
      layoutId: "default",
      bindings: {},
      slots: { form: { source: "customer-login", params: {} } },
      metadata: { title: { kind: "message", key: "login" }, description },
    },
    register: {
      layoutId: "default",
      bindings: {},
      slots: { form: { source: "customer-register", params: {} } },
      metadata: { title: { kind: "message", key: "register" }, description },
    },
    account: {
      layoutId: "default",
      bindings: {},
      slots: { form: { source: "customer-account", params: {} } },
      metadata: { title: { kind: "message", key: "account" }, description },
    },
  },
  assets: { images: {}, fonts: {} },
} as const)
