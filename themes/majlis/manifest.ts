import { defineTheme } from "@workspace/theme-contract/definition"

const page = { layoutId: "majlis", bindings: {} } as const
const description = { kind: "message", key: "intro" } as const
const subscribe = {
  offer: { source: "subscription-checkout", params: {}, renderer: "plans" },
} as const

export const definition = defineTheme({
  id: "majlis",
  purchaseMode: "subscription",
  categories: [{ id: "subscriptions", labelKey: "membership" }],
  settings: {
    fields: {
      accent: { kind: "color", default: "#7e4c34", labelKey: "accent" },
    },
  },
  assets: { images: {}, fonts: {} },
  messages: {
    ar: {
      name: "مجلس",
      description: "واجهة اشتراك شهري ومحتوى للأعضاء.",
      strings: {
        language: "لغة العرض",
        "members-area": "مساحة الأعضاء",
        manage: "إدارة العضوية",
        saved: "تم الحفظ",
        save: "حفظ الملف",
        "sign-out": "خروج",
        downloads: "التنزيلات",
        exclusive: "محتوى الأعضاء",
        "paid-until": "مدفوع حتى",
        "next-payment": "الدفعة المقبلة",
        "check-payment": "تحقق من الدفع",
        plans: "الباقات",
        navigation: "تنقّل العضوية",
        subscribe: "اشترك الآن",
        monthly: "شهريًا",
        empty: "لا توجد باقات متاحة حاليًا.",
        subscribed: "لديك اشتراك",
        unavailable: "الباقة غير متاحة",
        pending: "جارٍ الانتقال للدفع…",
        failed: "تعذّر بدء الاشتراك. حاول مجددًا.",
        identifier: "البريد أو اسم المستخدم",
        password: "كلمة المرور",
        name: "الاسم",
        email: "البريد الإلكتروني",
        username: "اسم المستخدم",
        "auth-failed": "تعذّر إرسال النموذج.",
        membership: "العضوية",
        intro: "اشترك شهريًا للوصول إلى محتوى الأعضاء.",
        checkout: "الاشتراك الشهري",
        account: "حسابي",
        login: "تسجيل الدخول",
        register: "إنشاء حساب",
        "loading-page": "جارٍ تجهيز الصفحة…",
        skip: "انتقل إلى المحتوى",
        accent: "اللون البارز",
      },
    },
    en: {
      name: "Majlis",
      description:
        "A storefront for a monthly membership with private content.",
      strings: {
        language: "Reading language",
        "members-area": "Members’ area",
        manage: "Manage membership",
        saved: "Changes saved",
        save: "Save profile",
        "sign-out": "Sign out",
        downloads: "Downloads",
        exclusive: "Members-only content",
        "paid-until": "Paid until",
        "next-payment": "Next payment",
        "check-payment": "Check payment",
        plans: "Plans",
        navigation: "Membership navigation",
        subscribe: "Subscribe now",
        monthly: "per month",
        empty: "There are no plans available yet.",
        subscribed: "You’re subscribed",
        unavailable: "Plan unavailable",
        pending: "Opening payment…",
        failed: "Could not start the subscription. Try again.",
        identifier: "Email or username",
        password: "Password",
        name: "Name",
        email: "Email",
        username: "Username",
        "auth-failed": "The form could not be submitted.",
        membership: "Membership",
        intro: "Subscribe monthly to access members-only content.",
        checkout: "Monthly subscription",
        account: "My account",
        login: "Sign in",
        register: "Create account",
        "loading-page": "Loading page…",
        skip: "Skip to content",
        accent: "Accent color",
      },
    },
  },
  pages: {
    home: {
      ...page,
      slots: subscribe,
      metadata: { title: { kind: "message", key: "membership" }, description },
    },
    checkout: {
      ...page,
      slots: subscribe,
      metadata: { title: { kind: "message", key: "checkout" }, description },
    },
    account: {
      ...page,
      slots: {
        content: {
          source: "customer-account",
          params: {},
          renderer: "member-area",
        },
      },
      metadata: { title: { kind: "message", key: "account" }, description },
    },
    login: {
      ...page,
      slots: {
        content: { source: "customer-login", params: {}, renderer: "sign-in" },
      },
      metadata: { title: { kind: "message", key: "login" }, description },
    },
    register: {
      ...page,
      slots: {
        content: {
          source: "customer-register",
          params: {},
          renderer: "sign-up",
        },
      },
      metadata: { title: { kind: "message", key: "register" }, description },
    },
  },
  layouts: {
    majlis: {
      bindings: {},
      slots: {
        menu: { source: "customer-menu", params: {}, renderer: "customer" },
      },
    },
  },
} as const)
