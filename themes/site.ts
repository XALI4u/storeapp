import { defineSite } from "@workspace/theme-contract/routing"

export const site = defineSite({
  routes: {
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
    home: {
      path: "/",
      indexing: "index",
    },
    login: {
      path: "/login",
      indexing: "noindex",
    },
    register: {
      path: "/register",
      indexing: "noindex",
    },
    account: {
      path: "/account",
      indexing: "noindex",
    },
  },
  redirects: [
    {
      from: {
        path: "/browse/:handle",
        localizedPaths: { ar: "/تصفح/:handle" },
      },
      to: { pageId: "category", params: { handle: { from: "handle" } } },
      kind: "permanent",
      queryKeys: [],
    },
  ],
} as const)
