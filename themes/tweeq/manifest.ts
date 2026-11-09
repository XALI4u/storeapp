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
        cart: "السلة",
        checkout: "مراجعة الشراء",
        "choose-market": "اختر السوق لعرض الأسعار",
        "more-markets": "أسواق أخرى",
        "display-currency": "عملة العرض",
        "price-unavailable": "هذا العرض غير متاح في السوق أو العملة المختارين.",
        "market-unavailable": "السوق أو عملة العرض غير متاحين.",
        inclusive: "شامل الضريبة",
        exclusive: "غير شامل الضريبة",
        configurations: "الخيارات وعروض البيع",
        "empty-configurations": "لا توجد خيارات منشورة هنا بعد.",
        "simple-product": "المنتج الأساسي",
        "empty-offers": "لا توجد عروض منشورة لهذا الاختيار.",
        ready: "جاهز",
        "made-to-order": "حسب الطلب",
        "next-configurations": "خيارات أخرى",
        "next-offers": "عروض أخرى",
        products: "المنتجات",
        "empty-products": "لا توجد منتجات منشورة هنا حتى الآن.",
        "next-products": "المزيد من المنتجات",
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
        cart: "Cart",
        checkout: "Review purchase",
        "choose-market": "Choose a market to view prices",
        "more-markets": "More markets",
        "display-currency": "Display currency",
        "price-unavailable":
          "This offer is unavailable in the selected market or currency.",
        "market-unavailable": "The market or display currency is unavailable.",
        inclusive: "Includes tax",
        exclusive: "Excludes tax",
        configurations: "Options and sales offers",
        "empty-configurations": "No published options yet.",
        "simple-product": "Base product",
        "empty-offers": "No published offers for this selection.",
        ready: "Ready",
        "made-to-order": "Made to order",
        "next-configurations": "More options",
        "next-offers": "More offers",
        products: "Products",
        "empty-products": "No published products here yet.",
        "next-products": "More products",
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
      layoutId: "default",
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
      layoutId: "default",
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
    cart: {
      layoutId: "default",
      bindings: {},
      slots: { form: { source: "customer-cart", params: {} } },
      metadata: { title: { kind: "message", key: "cart" }, description },
    },
    checkout: {
      layoutId: "default",
      bindings: {},
      slots: { form: { source: "customer-checkout", params: {} } },
      metadata: { title: { kind: "message", key: "checkout" }, description },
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
