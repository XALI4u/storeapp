import assert from "node:assert/strict"
import test from "node:test"
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  rm,
  symlink,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { initializeSite } from "../scripts/initialize-site.mjs"
import { syncThemes } from "../scripts/themes.mjs"

test("site discovery is read-only and initialization is explicit and refuses replacement", async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), "storeapp-site-"))
  try {
    await mkdir(path.join(workspace, "themes"))
    await syncThemes(workspace)
    await assert.rejects(readFile(path.join(workspace, "themes/site.ts")), {
      code: "ENOENT",
    })
    const generated = path.join(
      workspace,
      "packages/themes/src/generated/site.ts"
    )
    assert.match(await readFile(generated, "utf8"), /authoredSite = undefined/)
    const file = await initializeSite(workspace)
    const original = await readFile(file, "utf8")
    await assert.rejects(initializeSite(workspace), { code: "EEXIST" })
    await syncThemes(workspace)
    await mkdir(path.join(workspace, "node_modules/@workspace"), {
      recursive: true,
    })
    await symlink(
      path.resolve("packages/theme-contract"),
      path.join(workspace, "node_modules/@workspace/theme-contract"),
      "junction"
    )
    const { authoredSite } = await import(pathToFileURL(generated).href)
    assert.equal(authoredSite.routes.home.path, "/")
    assert.equal(authoredSite.routes.account.indexing, "noindex")
    await mkdir(path.join(workspace, "apps/storefront/public/assets"), {
      recursive: true,
    })
    await writeFile(
      path.join(workspace, "apps/storefront/public/assets/logo.svg"),
      "<svg/>"
    )
    await syncThemes(workspace)
    const assets = await import(
      pathToFileURL(
        path.join(workspace, "packages/themes/src/generated/public-paths.ts")
      ).href
    )
    assert.deepEqual(assets.reservedPublicPaths, ["/assets/logo.svg"])
    assert.equal(await readFile(file, "utf8"), original)
    await writeFile(
      file,
      'export const site = {}; throw new Error("must not execute")'
    )
    await assert.rejects(syncThemes(workspace), /site must contain only data/)
  } finally {
    assert.ok(
      path.resolve(workspace).startsWith(path.join(tmpdir(), "storeapp-site-"))
    )
    await rm(workspace, { recursive: true, force: true })
  }
})
