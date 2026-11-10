import assert from "node:assert/strict"
import test from "node:test"
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  cp,
  symlink,
  rm,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { createTheme, syncThemes } from "../scripts/themes.mjs"
import { checkThemeSources } from "../scripts/check-themes.mjs"
import { definitionFixture } from "./fixtures/theme-v3.mjs"

async function withWorkspace(run) {
  const workspace = await mkdtemp(path.join(tmpdir(), "storeapp-v3-tooling-"))
  try {
    await mkdir(path.join(workspace, "themes"))
    await run(workspace)
  } finally {
    assert.ok(
      path
        .resolve(workspace)
        .startsWith(path.resolve(tmpdir(), "storeapp-v3-tooling-"))
    )
    await rm(workspace, { recursive: true, force: true })
  }
}

test("the generated catalog discovers both versions without importing renderers or changing owner files", async () => {
  await withWorkspace(async (workspace) => {
    await cp("themes/package.json", path.join(workspace, "themes/package.json"))
    await createTheme("legacy", workspace)
    await writeFile(
      path.join(workspace, "themes/legacy/manifest.ts"),
      'export const manifest = { id: "legacy", contractVersion: 2, messages: { en: { name: "Legacy", description: "Compatibility test" } } }\nexport const defaultSettings = { accent: "#123456" }\n'
    )
    await createTheme("modern", workspace)
    const folder = path.join(workspace, "themes/modern")
    const source = `export const definition = ${JSON.stringify(definitionFixture("modern"))} as const\n`
    await writeFile(path.join(folder, "manifest.ts"), source)
    await writeFile(
      path.join(folder, "theme.tsx"),
      'throw new Error("Catalog must not import a renderer")\nexport const theme = null\n'
    )
    const site = 'export const site = { ownedBy: "merchant" }\n'
    await writeFile(path.join(workspace, "themes/site.ts"), site)
    await syncThemes(workspace)
    const generated = path.join(
      workspace,
      "packages/themes/src/generated/catalog.ts"
    )
    await cp(
      "packages/themes/src/registration.ts",
      path.join(workspace, "packages/themes/src/registration.ts")
    )
    await mkdir(path.join(workspace, "node_modules/@workspace"), {
      recursive: true,
    })
    await symlink(
      path.resolve("packages/theme-contract"),
      path.join(workspace, "node_modules/@workspace/theme-contract"),
      "junction"
    )
    await symlink(
      path.join(workspace, "themes"),
      path.join(workspace, "node_modules/@workspace/custom-themes"),
      "junction"
    )
    const { customCatalog } = await import(pathToFileURL(generated).href)
    assert.deepEqual(
      customCatalog.map((entry) => entry.kind),
      ["legacy", "defined"]
    )
    assert.equal(customCatalog[1].definition.id, "modern")
    const first = await readFile(generated, "utf8")
    await syncThemes(workspace)
    assert.equal(await readFile(generated, "utf8"), first)
    assert.equal(
      await readFile(path.join(folder, "manifest.ts"), "utf8"),
      source
    )
    assert.equal(
      await readFile(path.join(workspace, "themes/site.ts"), "utf8"),
      site
    )
    assert.equal(
      await readFile(path.join(workspace, "themes/package.json"), "utf8"),
      await readFile("themes/package.json", "utf8")
    )
  })
})

test("manifest dependency graphs cannot execute code or import React, fonts, CSS or storage", async () => {
  await withWorkspace(async (workspace) => {
    await createTheme("boundary", workspace)
    const folder = path.join(workspace, "themes/boundary")
    await mkdir(path.join(folder, "components"), { recursive: true })
    const manifest = path.join(folder, "manifest.ts")
    const original = await readFile(manifest, "utf8")
    for (const content of [
      'import "./styles.css"; export const definition = {}',
      'import { createElement } from "react"; export const definition = {}',
      'import { Inter } from "next/font/google"; export const definition = { font: Inter({}) }',
      "export const definition = (() => ({}))()",
      'export const definition = {}; console.log("side effect")',
      'export { definition } from "./theme"',
      'import { validateThemeDefinition as run } from "@workspace/theme-contract/definition"; export const definition = run({})',
    ]) {
      await writeFile(manifest, content)
      await assert.rejects(
        checkThemeSources(workspace),
        /manifest must contain only data/
      )
    }
    await writeFile(
      manifest,
      'import { data } from "./data"; export const definition = data\n'
    )
    await writeFile(
      path.join(folder, "data.ts"),
      'export const data = {}; throw new Error("side effect")'
    )
    await assert.rejects(
      checkThemeSources(workspace),
      /manifest must contain only data/
    )
    await writeFile(
      path.join(folder, "data.ts"),
      'export const data = {id:"boundary"} as const'
    )
    await checkThemeSources(workspace)
    await writeFile(manifest, original)
    await writeFile(
      path.join(folder, "components/storage.ts"),
      'export { something } from "@workspace/storage/contract"'
    )
    await assert.rejects(
      checkThemeSources(workspace),
      /request\/data access is owned by core/
    )
  })
})

test("v3 layout and fragment entries remain server components while interactive children are allowed", async () => {
  await withWorkspace(async (workspace) => {
    await createTheme("boundary", workspace)
    const folder = path.join(workspace, "themes/boundary")
    await mkdir(path.join(folder, "components"), { recursive: true })
    for (const directory of ["layouts", "fragments"]) {
      await mkdir(path.join(folder, directory), { recursive: true })
      const file = path.join(folder, directory, "entry.tsx")
      await writeFile(
        file,
        '"use client"; export function Entry(){return null}'
      )
      await assert.rejects(
        checkThemeSources(workspace),
        /page entry points must remain Server Components/
      )
      await writeFile(file, "export function Entry(){return <div />}")
    }
    await writeFile(
      path.join(folder, "components/toggle.tsx"),
      '"use client"; export function Toggle(){return <button />}'
    )
    await checkThemeSources(workspace)
  })
})
