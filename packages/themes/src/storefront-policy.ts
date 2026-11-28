export const storefrontLocales = ["ar", "en"] as const
export const storefrontPaths = {
  home: "/",
  login: "/login",
  register: "/register",
  account: "/account",
} as const
export const privatePages = ["login", "register", "account"] as const
export const paymentReturnPath = "/payment-return"

// The initial site matches the pages provided by the bundled starter.
export const defaultStorefrontSite = {
  routes: {
    home: { path: storefrontPaths.home, indexing: "index" },
    login: { path: storefrontPaths.login, indexing: "noindex" },
    register: { path: storefrontPaths.register, indexing: "noindex" },
    account: { path: storefrontPaths.account, indexing: "noindex" },
    cart: { path: "/cart", indexing: "noindex" },
    checkout: { path: "/checkout", indexing: "noindex" },
    product: {
      path: "/p/:handle",
      indexing: "index",
      resource: { source: "item", param: "handle" },
    },
    category: {
      path: "/c/:handle",
      indexing: "index",
      resource: { source: "category", param: "handle" },
    },
  },
  redirects: [],
} as const
