import { SETUP_PATH } from "@workspace/auth/paths"

// Application route contract; service origins remain validated environment settings.
export const routes = {
  dashboard: "/",
  themes: "/themes",
  media: "/media",
  markets: "/markets",
  pricing: "/pricing",
  products: "/products",
  categories: "/categories",
  users: "/users",
  apiKeys: "/api-keys",
  account: "/account",
  login: "/login",
  setup: SETUP_PATH,
} as const
