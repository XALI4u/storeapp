import "server-only"
import { validateDatabaseConfig } from "@workspace/database/config"
import { readRevalidationSecret } from "@workspace/themes/revalidation"
export function getStoreDatabaseConfig() {
  return validateDatabaseConfig({
    uri: process.env.MONGODB_URI ?? "",
    name: process.env.MONGODB_DATABASE ?? "",
  })
}
export function getRevalidationSecret() {
  return readRevalidationSecret(process.env)
}
