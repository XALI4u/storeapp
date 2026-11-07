import { defineSite } from "@workspace/theme-contract/routing"

export const site = defineSite({
  routes: {
    category: {
      path: "/browse/:handle",
      localizedPaths: { ar: "/تصفح/:handle" },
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
  redirects: [],
} as const)
