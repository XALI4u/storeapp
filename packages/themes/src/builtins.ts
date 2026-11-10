import { definition as canvas } from "./canvas/manifest.ts"

/** Data only: shared by catalog registration and authoring name validation. */
export const builtinDefinitions = [canvas] as const
export type BuiltinThemeId = (typeof builtinDefinitions)[number]["id"]
