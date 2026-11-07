import { definition as classic } from "./classic/manifest.ts"
import { definition as studio } from "./studio/manifest.ts"
import { definition as canvas } from "./canvas/manifest.ts"

/** Data only: shared by catalog registration and authoring name validation. */
export const builtinDefinitions = [classic, studio, canvas] as const
export type BuiltinThemeId = (typeof builtinDefinitions)[number]["id"]
