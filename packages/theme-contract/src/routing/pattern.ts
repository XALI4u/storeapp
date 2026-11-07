import { fail, id, text } from "../definition/check.ts"
import type { RoutePattern, Segment } from "./types.ts"

export function validSegment(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !value ||
    value === "." ||
    value === ".." ||
    /[\\/\u0000-\u001f\u007f]/.test(value)
  )
    return false
  try {
    encodeURIComponent(value)
    return true
  } catch {
    return false
  }
}
export function parsePattern(value: unknown, path: string): readonly Segment[] {
  text(value, path)
  if (value === "/") return []
  if (!value.startsWith("/") || /[?#%*\[\]]/.test(value))
    fail("INVALID_ROUTE_PATTERN", path)
  const used = new Set<string>()
  return value
    .slice(1)
    .split("/")
    .map((value) => {
      if (!validSegment(value)) fail("INVALID_ROUTE_SEGMENT", path)
      if (!value.startsWith(":")) return { kind: "static", value }
      const name = value.slice(1)
      id(name, path)
      if (used.has(name)) fail("DUPLICATE_ROUTE_PARAMETER", path)
      used.add(name)
      return { kind: "param", value: name }
    })
}
export function localizedPattern(pattern: RoutePattern, locale: string) {
  return pattern.localizedPaths?.[locale] ?? pattern.path
}
export function matchSegments(
  pattern: readonly Segment[],
  segments: readonly string[]
) {
  if (pattern.length !== segments.length) return null
  const params: Record<string, string> = {}
  for (let index = 0; index < pattern.length; index++) {
    const part = pattern[index]!,
      value = segments[index]!
    if (part.kind === "static" && part.value !== value) return null
    if (part.kind === "param") params[part.value] = value
  }
  return params
}
export function overlaps(a: readonly Segment[], b: readonly Segment[]) {
  return (
    a.length === b.length &&
    a.every(
      (part, index) =>
        part.kind === "param" ||
        b[index]!.kind === "param" ||
        part.value === b[index]!.value
    )
  )
}
export function sameShape(a: readonly Segment[], b: readonly Segment[]) {
  return (
    a.length === b.length &&
    a.every(
      (part, index) =>
        part.kind === b[index]!.kind &&
        (part.kind === "param" || part.value === b[index]!.value)
    )
  )
}
export function comparePatterns(
  a: { segments: readonly Segment[] },
  b: { segments: readonly Segment[] }
) {
  for (
    let index = 0;
    index < Math.min(a.segments.length, b.segments.length);
    index++
  ) {
    const left = a.segments[index]!,
      right = b.segments[index]!
    if (left.kind !== right.kind) return left.kind === "static" ? -1 : 1
    if (left.kind === "static" && left.value !== right.value)
      return left.value < right.value ? -1 : 1
  }
  return a.segments.length - b.segments.length
}
