import "server-only"
import { readRevalidationTarget } from "@workspace/themes/revalidation"
export function getThemeRevalidationTarget() {
  return readRevalidationTarget(process.env)
}
