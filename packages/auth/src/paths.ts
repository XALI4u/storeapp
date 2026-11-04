// Public HTTP/cookie contract shared by the adapter and its UI consumers.
export const AUTH_BASE_PATH = "/api/auth"
export const ADMIN_SESSION_AUDIENCE = "storeapp-admin"
export const CUSTOMER_SESSION_AUDIENCE = "storeapp-customer"
export const SETUP_PATH = "/setup"
export const SETUP_COOKIE = "storeapp-setup"
export const AUTH_ROUTES = {
  signIn: "/sign-in/email",
  signInUsername: "/sign-in/username",
  signUp: "/sign-up/email",
  signOut: "/sign-out",
  session: "/get-session",
} as const
export const AUTH_URLS = {
  signIn: AUTH_BASE_PATH + AUTH_ROUTES.signIn,
  signOut: AUTH_BASE_PATH + AUTH_ROUTES.signOut,
  session: AUTH_BASE_PATH + AUTH_ROUTES.session,
} as const
