import { isThemeId } from "../id.mjs"
import type { ValidationIssue } from "./types.ts"

export class ThemeValidationError extends Error {
  readonly issues: readonly ValidationIssue[]
  constructor(code: string, path: string) {
    super(`${code}: ${path}`)
    this.name = "ThemeValidationError"
    this.issues = [{ code, path }]
  }
}
export function fail(code: string, path: string): never {
  throw new ThemeValidationError(code, path)
}
export function record(value: unknown, path: string): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    fail("EXPECTED_OBJECT", path)
  return value as Record<string, unknown>
}
export function keys(
  value: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[],
  path: string
) {
  for (const key of required)
    if (!Object.hasOwn(value, key)) fail("MISSING_FIELD", `${path}.${key}`)
  for (const key of Object.keys(value))
    if (!required.includes(key) && !optional.includes(key))
      fail("UNKNOWN_FIELD", `${path}.${key}`)
}
export function text(value: unknown, path: string): asserts value is string {
  if (typeof value !== "string" || !value.trim()) fail("EXPECTED_TEXT", path)
}
export function id(value: unknown, path: string): asserts value is string {
  if (!isThemeId(value)) fail("INVALID_IDENTIFIER", path)
}
export function positive(value: unknown, path: string, integer = false) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value <= 0 ||
    (integer && !Number.isSafeInteger(value))
  )
    fail("EXPECTED_POSITIVE_NUMBER", path)
}
export function namedRecord(value: unknown, path: string) {
  const result = record(value, path)
  for (const key of Object.keys(result)) id(key, `${path}.${key}`)
  return result
}
/** Definitions must be data, including at nested properties and array entries. */
export function serializable(
  value: unknown,
  path: string,
  parents = new Set()
) {
  if (value === null || typeof value === "string" || typeof value === "boolean")
    return
  if (typeof value === "number" && Number.isFinite(value)) return
  if (typeof value !== "object" || !value) fail("NON_SERIALIZABLE", path)
  if (parents.has(value)) fail("CYCLIC_DEFINITION", path)
  if (!Array.isArray(value)) record(value, path)
  parents.add(value)
  for (const key of Reflect.ownKeys(value)) {
    if (Array.isArray(value) && key === "length") continue
    if (typeof key !== "string") fail("NON_SERIALIZABLE", path)
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!
    if (!descriptor.enumerable || !("value" in descriptor))
      fail("NON_SERIALIZABLE", `${path}.${key}`)
    serializable(descriptor.value, `${path}.${key}`, parents)
  }
  parents.delete(value)
}
