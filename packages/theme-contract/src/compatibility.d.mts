export const THEME_CONTRACT_VERSION: 2
export const THEME_CONTRACT_API_VERSION: "2.0.0"
export class ThemeCompatibilityError extends Error {
  constructor(id: string, requirement: string, available: string)
}
export function parseContractVersion(value: unknown): [number, number, number]
export function assertThemeCompatibility(
  manifest: {
    id: string
    contractVersion: number
    minimumContractVersion?: string
  },
  available?: string
): void
