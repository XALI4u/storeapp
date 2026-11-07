import assert from "node:assert/strict"
import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import { gzipSync } from "node:zlib"

const [output, serverMarker, ...extra] = process.argv.slice(2)
if (!output || !serverMarker || extra.length)
  throw new Error(
    "Usage: node scripts/check-theme-client-artifacts.mjs <next-output> <server-only-marker>"
  )
const folder = path.resolve(output, "static")
const totals = Object.fromEntries(
  ["javascript", "css", "fonts"].map((kind) => [
    kind,
    { files: 0, bytes: 0, gzipBytes: 0 },
  ])
)
for (const file of await readdir(folder, { recursive: true })) {
  const kind = file.endsWith(".js")
    ? "javascript"
    : file.endsWith(".css")
      ? "css"
      : /\.(woff2?|ttf|otf)$/.test(file)
        ? "fonts"
        : null
  if (!kind) continue
  const content = await readFile(path.join(folder, file))
  if (kind === "javascript")
    assert.ok(
      !content.includes(Buffer.from(serverMarker)),
      `Server theme implementation leaked into client JavaScript: ${file}`
    )
  totals[kind].files++
  totals[kind].bytes += content.length
  totals[kind].gzipBytes += gzipSync(content).length
}
assert.ok(
  totals.javascript.files && totals.css.files && totals.fonts.files,
  "Expected JavaScript, CSS and local font artifacts"
)
console.log(
  JSON.stringify(
    {
      scope:
        "All published static artifacts, not bytes transferred by one page visit",
      serverMarkerAbsent: serverMarker,
      totals,
    },
    null,
    2
  )
)
