import "server-only"
import { THEME_REVALIDATION_PATH } from "@workspace/theme-contract"
import { readRevalidationTarget as readTarget } from "@workspace/revalidation/server"
export {
  readRevalidationSecret,
  isRevalidationAuthorized,
  requestRevalidation as requestThemeRevalidation,
} from "@workspace/revalidation/server"
/** Compatibility export for the existing theme-specific endpoint. */
export function readRevalidationTarget(
  env: Readonly<Record<string, string | undefined>>
) {
  return readTarget(env, THEME_REVALIDATION_PATH)
}
