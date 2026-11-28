import assert from "node:assert/strict"
import test from "node:test"
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  cp,
  rm,
  readdir,
  symlink,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
import { execFileSync } from "node:child_process"
import { createTheme, syncThemes } from "../scripts/themes.mjs"
import { themeCategoryOptions } from "../apps/admin/features/themes/catalog.ts"
import {
  registerTheme,
  checkRegisteredThemeForSite,
} from "../packages/themes/src/registration.ts"
import { themeSiteRequirements } from "../packages/themes/src/site.ts"

async function fixture(run) {
  const root = await mkdtemp(path.join(tmpdir(), "storeapp-generator-"))
  try {
    await mkdir(path.join(root, "themes"))
    await run(root)
  } finally {
    assert.equal(path.dirname(root), path.resolve(tmpdir()))
    assert.match(path.basename(root), /^storeapp-generator-/)
    await rm(root, { recursive: true, force: true })
  }
}
async function snapshot(folder) {
  const result = {}
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (entry.isDirectory())
      result[entry.name] = await snapshot(path.join(folder, entry.name))
    else
      result[entry.name] = (
        await readFile(path.join(folder, entry.name))
      ).toString("hex")
  }
  return result
}

test("missing registries and simultaneous create/sync preserve every author file", async () =>
  fixture(async (root) => {
    await cp("themes/package.json", path.join(root, "themes/package.json"))
    await writeFile(
      path.join(root, "themes/site.ts"),
      "export const site = { routes: {}, redirects: [] } as const\n"
    )
    await createTheme("merchant", root)
    const before = await snapshot(path.join(root, "themes"))
    const generated = path.join(root, "packages/themes/src/generated")
    const originalRegistry = await snapshot(generated)
    await rm(generated, { recursive: true })
    await Promise.all(Array.from({ length: 4 }, () => syncThemes(root)))
    assert.deepEqual(await snapshot(generated), originalRegistry)
    assert.deepEqual(await snapshot(path.join(root, "themes")), before)
    const concurrent = await Promise.allSettled([
      createTheme("second", root),
      createTheme("second", root),
      syncThemes(root),
    ])
    assert.equal(
      concurrent.filter((result) => result.status === "rejected").length,
      1
    )
    assert.deepEqual(
      await snapshot(path.join(root, "themes/merchant")),
      before.merchant
    )
    assert.match(
      await readFile(path.join(generated, "catalog.ts"), "utf8"),
      /second\/manifest/
    )
    assert.equal(
      (await readdir(root)).some((name) => name.startsWith(".theme")),
      false
    )
  }))

test("failed publication removes only the new theme and leaves no partial registration", async () =>
  fixture(async (root) => {
    await createTheme("merchant", root)
    const generated = path.join(root, "packages/themes/src/generated")
    const before = await snapshot(path.join(root, "themes"))
    const catalog = await readFile(path.join(generated, "catalog.ts"), "utf8")
    const styles = path.join(generated, "styles.css")
    await rm(styles)
    await mkdir(styles)
    await writeFile(path.join(styles, "owner.txt"), "keep")
    await assert.rejects(createTheme("failed", root), /Invalid registry file/)
    assert.deepEqual(await snapshot(path.join(root, "themes")), before)
    assert.equal(
      await readFile(path.join(generated, "catalog.ts"), "utf8"),
      catalog
    )
    assert.equal(await readFile(path.join(styles, "owner.txt"), "utf8"), "keep")
    assert.equal(
      (await readdir(root)).some((name) => name.startsWith(".theme")),
      false
    )
    await rm(styles, { recursive: true })
    await syncThemes(root)
    await createTheme("recovered", root)
    assert.doesNotMatch(
      await readFile(path.join(generated, "catalog.ts"), "utf8"),
      /failed\/manifest/
    )
  }))

test("generated CSS discovers nested page utilities and theme resources through the real stylesheet", async () =>
  fixture(async (root) => {
    await cp("themes/package.json", path.join(root, "themes/package.json"))
    await createTheme("resources", root)
    const folder = path.join(root, "themes/resources")
    assert.match(
      await readFile(path.join(folder, "styles.css"), "utf8"),
      /\[data-store-theme="resources"\]/
    )
    assert.match(
      await readFile(path.join(folder, "ui/button.tsx"), "utf8"),
      /buttonStyles/
    )
    await mkdir(path.join(folder, "pages/company/story"), { recursive: true })
    await writeFile(
      path.join(folder, "pages/company/story/page.tsx"),
      'export function Story() { return <article className="grid-cols-[13rem_1fr] scroll-mt-[73px]" /> }'
    )
    await writeFile(
      path.join(folder, "pages/company/story/art.css"),
      '[data-store-theme="resources"] { --nested-art-resource: 1; }'
    )
    await writeFile(
      path.join(folder, "styles.css"),
      '@import "./pages/company/story/art.css";\n'
    )
    await cp(
      "packages/themes/src/styles.css",
      path.join(root, "packages/themes/src/styles.css")
    )
    await mkdir(path.join(root, "node_modules/@workspace"), { recursive: true })
    await symlink(
      path.join(root, "themes"),
      path.join(root, "node_modules/@workspace/custom-themes"),
      "junction"
    )
    await syncThemes(root)
    await mkdir(path.join(root, "packages/themes/src/canvas"), {
      recursive: true,
    })
    await cp(
      "packages/themes/src/canvas/styles.css",
      path.join(root, "packages/themes/src/canvas/styles.css")
    )
    const require = createRequire(
      new URL("../packages/ui/package.json", import.meta.url)
    )
    const plugin = require.resolve("@tailwindcss/postcss")
    const postcss = createRequire(plugin)("postcss")
    const css = await postcss([require("@tailwindcss/postcss")()]).process(
      `@import "${path.resolve("packages/ui/node_modules/tailwindcss/index.css").replaceAll("\\", "/")}" source(none);\n@import "./packages/themes/src/styles.css";`,
      { from: path.join(root, "probe.css") }
    )
    assert.match(css.css, /grid-template-columns:\s*13rem 1fr/)
    assert.match(css.css, /scroll-margin-top:\s*73px/)
    assert.match(css.css, /\[data-store-theme=["']?resources["']?\]/)
    assert.match(css.css, /--nested-art-resource:\s*1/)
  }))

test("working starter selection and multiple discovery labels expose two themes in one admin category", async () =>
  fixture(async (root) => {
    await symlink(
      path.resolve("themes/node_modules"),
      path.join(root, "node_modules"),
      "junction"
    )
    await createTheme("digital-one", root, {
      starter: "canvas",
      categories: ["digital", "services"],
    })
    await createTheme("digital-two", root, {
      starter: "canvas",
      categories: ["digital"],
    })
    const entries = []
    for (const name of ["digital-one", "digital-two"]) {
      const module = await import(
        pathToFileURL(path.join(root, "themes", name, "manifest.ts")).href
      )
      const entry = registerTheme(module)
      entries.push(entry)
      const requirements = themeSiteRequirements
      assert.deepEqual(
        checkRegisteredThemeForSite(entry, requirements, entry.defaultSettings),
        []
      )
      const missingIdentity = {
        ...requirements,
        availableSources: ["store-profile"],
      }
      assert.ok(
        checkRegisteredThemeForSite(
          entry,
          missingIdentity,
          entry.defaultSettings
        ).some((issue) => issue.code === "UNAVAILABLE_SOURCE")
      )
    }
    for (const locale of ["ar", "en"]) {
      const categories = themeCategoryOptions(entries, locale)
      assert.deepEqual(
        categories.find((option) => option.id === "digital").themeIds,
        ["digital-one", "digital-two"]
      )
      assert.deepEqual(
        categories.find((option) => option.id === "services").themeIds,
        ["digital-one"]
      )
      assert.equal(
        categories.find((option) => option.id === "digital").label,
        locale === "ar" ? "رقمي" : "Digital"
      )
    }
    assert.deepEqual(
      entries.map((entry) => entry.definition.id),
      ["digital-one", "digital-two"]
    )
    for (const name of ["digital-one", "digital-two"])
      assert.match(
        await readFile(path.join(root, "themes", name, "styles.css"), "utf8"),
        new RegExp(name)
      )
    for (const options of [
      { starter: "../bad" },
      { categories: ["missing"] },
      { categories: ["digital", "digital"] },
      { categories: [] },
    ])
      await assert.rejects(createTheme("invalid", root, options))
    await assert.rejects(
      readFile(path.join(root, "themes/invalid/manifest.ts")),
      { code: "ENOENT" }
    )
    const help = execFileSync(
      process.execPath,
      ["scripts/themes.mjs", "create", "--help"],
      { encoding: "utf8" }
    )
    assert.match(help, /--starter/)
    assert.match(help, /Starters: canvas/)
    assert.match(help, /--category/)
    assert.throws(() =>
      execFileSync(
        process.execPath,
        ["scripts/themes.mjs", "create", "unused", "--unknown", "bad"],
        { stdio: "pipe" }
      )
    )
  }))
