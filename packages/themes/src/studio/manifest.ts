import { defineTheme } from "@workspace/theme-contract/definition"
export const definition = defineTheme({
  id: "studio",
  messages: {
    ar: {
      name: "ستوديو",
      description: "تخطيط تحريري بعمود جانبي ومساحة عنوان واسعة.",
      strings: {
        general: "متعدد الاستخدامات",
        welcome: "أهلاً بك في متجرنا.",
        skip: "انتقل إلى المحتوى",
        home: "الرئيسية",
        login: "تسجيل الدخول",
        register: "إنشاء حساب",
        account: "حسابي",
        accent: "اللون البارز",
      },
    },
    en: {
      name: "Studio",
      description:
        "An editorial layout with a side column and a spacious headline.",
      strings: {
        general: "Multipurpose",
        welcome: "Welcome to our store.",
        skip: "Skip to content",
        home: "Home",
        login: "Sign in",
        register: "Create an account",
        account: "My account",
        accent: "Accent color",
      },
    },
  },
  categories: [
    {
      id: "multipurpose",
      labelKey: "general",
    },
  ],
  settings: {
    fields: {
      accent: {
        kind: "color",
        default: "#087f5b",
        labelKey: "accent",
      },
    },
  },
  pages: {
    home: {
      layoutId: "default",
      bindings: {
        profile: {
          source: "store-profile",
          params: {},
        },
      },
      slots: {},
      metadata: {
        title: {
          kind: "data",
          binding: "profile",
          field: "name",
        },
        description: {
          kind: "message",
          key: "welcome",
        },
      },
    },
    login: {
      layoutId: "default",
      bindings: {},
      slots: {
        form: {
          source: "customer-login",
          params: {},
        },
      },
      metadata: {
        title: {
          kind: "message",
          key: "login",
        },
        description: {
          kind: "message",
          key: "welcome",
        },
      },
    },
    register: {
      layoutId: "default",
      bindings: {},
      slots: {
        form: {
          source: "customer-register",
          params: {},
        },
      },
      metadata: {
        title: {
          kind: "message",
          key: "register",
        },
        description: {
          kind: "message",
          key: "welcome",
        },
      },
    },
    account: {
      layoutId: "default",
      bindings: {},
      slots: {
        form: {
          source: "customer-account",
          params: {},
        },
      },
      metadata: {
        title: {
          kind: "message",
          key: "account",
        },
        description: {
          kind: "message",
          key: "welcome",
        },
      },
    },
  },
  layouts: {
    default: {
      bindings: {},
      slots: {
        menu: {
          source: "customer-menu",
          params: {},
        },
      },
      mainClassName: "flex w-full flex-col justify-center gap-10 p-8 md:p-16",
      skipLinkClassName: "sr-only focus:not-sr-only",
      skipLinkLabelKey: "skip",
    },
  },
  assets: {
    images: {},
    fonts: {},
  },
} as const)
