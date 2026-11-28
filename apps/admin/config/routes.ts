import { SETUP_PATH } from "@workspace/auth/paths"

// Application route contract; service origins remain validated environment settings.
export const routes = {
  dashboard: "/",
  themes: "/themes",
  media: "/media",
  markets: "/markets",
  orders: "/orders",
  subscriptions: "/subscriptions",
  settings: "/settings",
  shipping: "/settings/shipping",
  payments: "/payments",
  pricing: "/pricing",
  variants: "/products/variants",
  products: "/products",
  categories: "/categories",
  users: "/users",
  apiKeys: "/api-keys",
  account: "/account",
  login: "/login",
  setup: SETUP_PATH,
} as const
