// Shared by the JavaScript CLI and the runtime contract; no TypeScript loader needed.
export function isThemeId(value) {
  return typeof value === "string" && value !== "constructor" && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value)
}
