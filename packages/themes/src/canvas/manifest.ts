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
        cart: "السلة",
        checkout: "مراجعة الشراء",
        home: "العودة إلى المتجر",
        accent: "اللون البارز",
        typography: "خط الواجهة",
        sans: "بلا زوائد",
        serif: "خط كتابي",
        artwork: "صورة الواجهة",
        "artwork-description": "اختر رسماً مضمناً أو صورة من مكتبة الوسائط.",
        menu: "قائمة الحساب في الترويسة",
        children: "التصنيفات الفرعية",
        "choose-market": "اختر السوق لعرض الأسعار",
        "more-markets": "أسواق أخرى",
        "display-currency": "عملة العرض",
        "price-unavailable": "هذا العرض غير متاح في السوق أو العملة المختارين.",
        "market-unavailable": "السوق أو عملة العرض غير متاحين.",
        "approximate-price": "تقريباً",
        inclusive: "شامل الضريبة",
        exclusive: "غير شامل الضريبة",
        configurations: "الخيارات وعروض البيع",
        "select-variant": "اختر الخيار المناسب",
        "clear-variant": "إلغاء اختيار الخيار",
        "variant-first":
          "اختر أحد الخيارات أعلاه لعرض سعره وإمكانية إضافته للسلة.",
        "price-needs-market": "اختر سوقاً لعرض السعر وإضافة هذا العرض للسلة.",
        "no-markets": "لا توجد أسواق متاحة حالياً.",
        "empty-configurations": "لا توجد خيارات منشورة هنا بعد.",
        "simple-product": "المنتج الأساسي",
        "empty-offers": "هذا الاختيار غير متاح للإضافة إلى السلة حالياً.",
        ready: "جاهز",
        "made-to-order": "حسب الطلب",
        "next-configurations": "خيارات أخرى",
        "next-offers": "عروض أخرى",
        products: "المنتجات",
        "empty-products": "لا توجد منتجات منشورة هنا حتى الآن.",
        "next-products": "المزيد من المنتجات",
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
        cart: "Cart",
        checkout: "Review purchase",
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
        "choose-market": "Choose a market to view prices",
        "more-markets": "More markets",
        "display-currency": "Display currency",
        "price-unavailable":
          "This offer is unavailable in the selected market or currency.",
        "market-unavailable": "The market or display currency is unavailable.",
        "approximate-price": "Approx.",
        inclusive: "Includes tax",
        exclusive: "Excludes tax",
        configurations: "Options and sales offers",
        "select-variant": "Choose an option",
        "clear-variant": "Clear option selection",
        "variant-first":
          "Choose an option above to see its price and whether it can be added to your cart.",
        "price-needs-market":
          "Choose a market to see the price and add this offer to your cart.",
        "no-markets": "No markets are available right now.",
        "empty-configurations": "No published options yet.",
        "simple-product": "Base product",
        "empty-offers": "This selection cannot be added to the cart right now.",
        ready: "Ready",
        "made-to-order": "Made to order",
        "next-configurations": "More options",
        "next-offers": "More offers",
        products: "Products",
        "empty-products": "No published products here yet.",
        "next-products": "More products",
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
        products: {
          source: "item-list",
          params: {
            category: "all",
            pageId: "product",
            cursorQuery: "products-after",
          },
        },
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
    product: {
      layoutId: "editorial",
      bindings: {
        product: { source: "item", params: {} },
        commerce: {
          source: "item-commerce",
          params: {
            marketQuery: "market",
            currencyQuery: "currency",
            marketsCursorQuery: "markets-after",
            variantQuery: "variant",
            variantsCursorQuery: "variants-after",
            offersCursorQuery: "offers-after",
          },
        },
      },
      slots: {},
      metadata: {
        title: { kind: "data", binding: "product", field: "name" },
        description,
      },
    },
    category: {
      layoutId: "editorial",
      bindings: {
        category: { source: "category", params: {} },
        products: {
          source: "item-list",
          params: {
            category: "current",
            pageId: "product",
            cursorQuery: "products-after",
          },
        },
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
    cart: {
      ...login,
      slots: { form: { source: "customer-cart", params: {} } },
      metadata: { title: { kind: "message", key: "cart" }, description },
    },
    checkout: {
      ...login,
      slots: { form: { source: "customer-checkout", params: {} } },
      metadata: { title: { kind: "message", key: "checkout" }, description },
    },
    account,
  },
  layouts: {
    editorial: {
      ...layout,
      slots: {
        menu: { source: "customer-menu", params: {}, visibility: "show-menu" },
        market: { source: "market-selector", params: {} },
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
