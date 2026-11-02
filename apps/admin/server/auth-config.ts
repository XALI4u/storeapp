import "server-only"
import { readAuthConfig } from "@workspace/auth/config"
import { ADMIN_SESSION_AUDIENCE } from "@workspace/auth/paths"
import { readSetupPolicy } from "@workspace/auth/setup-policy"

export function getAuthConfig() {
  return readAuthConfig(process.env, {
    originKey: "ADMIN_URL",
    cookiePrefix: ADMIN_SESSION_AUDIENCE,
  })
}

export function getSetupPolicy() {
  return readSetupPolicy(process.env)
}
