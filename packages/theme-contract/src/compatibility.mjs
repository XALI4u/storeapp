// The major remains compatible with existing v2 manifests. Never import this
// value into an authored manifest: that would silently relabel old theme code.
export const THEME_CONTRACT_VERSION = 2
export const THEME_CONTRACT_API_VERSION = "2.0.0"

// Keep the original v2 defaults above stable for existing consumers.
export const SUPPORTED_THEME_CONTRACTS = Object.freeze({
  2: THEME_CONTRACT_API_VERSION,
  3: "3.0.0",
})

export function assertSupportedThemeCompatibility(
  manifest,
  supported = SUPPORTED_THEME_CONTRACTS
) {
  const major = manifest.contractVersion
  if (!Number.isSafeInteger(major) || !Object.hasOwn(supported, major))
    throw new ThemeCompatibilityError(
      manifest.id,
      `${major}.x`,
      Object.values(supported).join(", ")
    )
  assertThemeCompatibility(manifest, supported[major])
}

export class ThemeCompatibilityError extends Error {
  constructor(id, requirement, available) {
    super(
      `Theme "${id}" requires contract ${requirement}; core provides ${available}. See docs/upstream-updates.md before updating this theme.`
    )
    this.name = "ThemeCompatibilityError"
  }
}

export function parseContractVersion(value) {
  if (
    typeof value !== "string" ||
    !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)
  )
    throw new Error("INVALID_THEME_CONTRACT_VERSION")
  const numbers = value.split(".").map(Number)
  if (numbers.some((number) => !Number.isSafeInteger(number)))
    throw new Error("INVALID_THEME_CONTRACT_VERSION")
  return numbers
}

export function assertThemeCompatibility(
  manifest,
  available = THEME_CONTRACT_API_VERSION
) {
  const current = parseContractVersion(available)
  const major = manifest.contractVersion
  if (!Number.isSafeInteger(major) || major < 1 || major !== current[0])
    throw new ThemeCompatibilityError(manifest.id, `${major}.x`, available)
  if (manifest.minimumContractVersion !== undefined) {
    const minimum = parseContractVersion(manifest.minimumContractVersion)
    if (minimum[0] !== major)
      throw new Error(
        `Theme "${manifest.id}" declares conflicting contract major and minimum version`
      )
    if (
      minimum[1] > current[1] ||
      (minimum[1] === current[1] && minimum[2] > current[2])
    )
      throw new ThemeCompatibilityError(
        manifest.id,
        `>=${manifest.minimumContractVersion}`,
        available
      )
  }
}
