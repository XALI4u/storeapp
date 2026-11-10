import assert from "node:assert/strict"
import test from "node:test"
import { execFileSync } from "node:child_process"
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  cp,
  rm,
  symlink,
  readdir,
} from "node:fs/promises"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { createTheme, syncThemes } from "../scripts/themes.mjs"
import { auditUpstream } from "../scripts/upstream-check.mjs"
import { themeRuntime } from "./helpers/theme-runtime.mjs"
import { themeSiteRequirements } from "../packages/themes/src/site.ts"
import { createThemeLoader } from "../packages/themes/src/loader.ts"
import { checkRegisteredThemeForSite } from "../packages/themes/src/registration.ts"
import {
  assertThemeCompatibility,
  ThemeCompatibilityError,
} from "../packages/theme-contract/src/compatibility.mjs"

const root = fileURLToPath(new URL("../", import.meta.url))
const require = createRequire(import.meta.url)
async function snapshot(directory) {
  const files = {}
  async function visit(folder, prefix = "") {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const relative = `${prefix}${entry.name}`
      const file = path.join(folder, entry.name)
      if (entry.isDirectory()) await visit(file, `${relative}/`)
      else files[relative] = (await readFile(file)).toString("hex")
    }
  }
  await visit(directory)
  return files
}
const git = (cwd, ...args) =>
  execFileSync(
    "git",
    ["-c", "core.hooksPath=", "-c", "commit.gpgSign=false", ...args],
    { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
  ).trim()
const configure = (cwd) => {
  git(cwd, "config", "user.name", "Fixture")
  git(cwd, "config", "user.email", "fixture@example.invalid")
}
const commit = (cwd, message) => {
  git(cwd, "add", ".")
  git(cwd, "commit", "-m", message)
  return git(cwd, "rev-parse", "HEAD")
}

test("legacy v2 manifests remain compatible without silently changing their version", () => {
  const legacy = Object.freeze({ id: "merchant", contractVersion: 2 })
  assert.doesNotThrow(() => assertThemeCompatibility(legacy))
  assert.doesNotThrow(() => assertThemeCompatibility(legacy, "2.1.0"))
  assert.doesNotThrow(() =>
    assertThemeCompatibility({ ...legacy, minimumContractVersion: "2.0.0" })
  )
  assert.throws(
    () =>
      assertThemeCompatibility({ ...legacy, minimumContractVersion: "2.1.0" }),
    ThemeCompatibilityError
  )
  assert.throws(
    () =>
      assertThemeCompatibility({ ...legacy, minimumContractVersion: "2.0.1" }),
    ThemeCompatibilityError
  )
  for (const contractVersion of [1, 3, "2", undefined])
    assert.throws(
      () => assertThemeCompatibility({ ...legacy, contractVersion }),
      ThemeCompatibilityError
    )
  for (const minimumContractVersion of [
    "^2.0.0",
    "2.0",
    "02.0.0",
    "2.0.0-beta",
    "3.0.0",
  ])
    assert.throws(() =>
      assertThemeCompatibility({ ...legacy, minimumContractVersion })
    )
  assert.deepEqual(legacy, { id: "merchant", contractVersion: 2 })
})

test("the initial v2 theme consumer still typechecks against the current contract", async () => {
  const fixture = await mkdtemp(path.join(tmpdir(), "storeapp-v2-consumer-"))
  try {
    const source = path.join(fixture, "theme.tsx")
    await cp(path.join(root, "tests/fixtures/theme-contract-v2.tsx"), source)
    await symlink(
      path.join(root, "themes/node_modules"),
      path.join(fixture, "node_modules"),
      process.platform === "win32" ? "junction" : "dir"
    )
    const ts = require("typescript")
    const program = ts.createProgram([source], {
      noEmit: true,
      strict: true,
      skipLibCheck: true,
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      target: ts.ScriptTarget.ES2022,
    })
    assert.deepEqual(
      ts
        .getPreEmitDiagnostics(program)
        .map((error) =>
          ts.flattenDiagnosticMessageText(error.messageText, "\n")
        ),
      []
    )
  } finally {
    assert.ok(fixture.startsWith(path.join(tmpdir(), "storeapp-v2-consumer-")))
    await rm(fixture, { recursive: true, force: true })
  }
})

test("a real upstream merge preserves fork code and regenerates ignored registries", async () => {
  const fixture = await mkdtemp(path.join(tmpdir(), "storeapp-upstream-"))
  try {
    const upstream = path.join(fixture, "upstream")
    const fork = path.join(fixture, "fork")
    await mkdir(path.join(upstream, "themes"), { recursive: true })
    await cp(path.join(root, ".gitignore"), path.join(upstream, ".gitignore"))
    await cp(
      path.join(root, "upstream-policy.json"),
      path.join(upstream, "upstream-policy.json")
    )
    await cp(
      path.join(root, "themes/package.json"),
      path.join(upstream, "themes/package.json")
    )
    await writeFile(path.join(upstream, "core.txt"), "core before update\n")
    await mkdir(path.join(upstream, "packages/themes/src"), { recursive: true })
    await cp(
      path.join(root, "packages/themes/src/registration.ts"),
      path.join(upstream, "packages/themes/src/registration.ts")
    )
    git(upstream, "init", "-b", "main")
    configure(upstream)
    const base = commit(upstream, "Initial core")
    git(fixture, "clone", upstream, fork)
    configure(fork)
    await createTheme("merchant", fork)
    await symlink(
      path.join(root, "apps/storefront/node_modules"),
      path.join(fixture, "node_modules"),
      "junction"
    )
    const loadModule = themeRuntime(fixture)
    const frozen = path.join(root, "tests/fixtures/theme-contract-v2.tsx")
    const { theme: legacy } = await loadModule(frozen)
    const legacyFolder = path.join(fork, "themes", legacy.manifest.id)
    await mkdir(legacyFolder)
    await cp(frozen, path.join(legacyFolder, "theme.tsx"))
    await writeFile(
      path.join(legacyFolder, "manifest.ts"),
      `export const manifest = ${JSON.stringify(legacy.manifest)}\nexport const defaultSettings = { accent: "#123456" }\n`
    )
    await writeFile(path.join(legacyFolder, "styles.css"), "")
    const legacyBefore = await snapshot(legacyFolder)
    const authored = path.join(fork, "themes/merchant/theme.tsx")
    const starter = await readFile(authored, "utf8")
    const customized = starter.replace(
      /<h1 className="[^"]+">(\s*\{data\.profile\.name\}\s*)<\/h1>/,
      '<h1 className="text-6xl">$1</h1>'
    )
    assert.notEqual(customized, starter)
    await writeFile(authored, customized)
    const before = await readFile(authored)
    const themeBefore = await snapshot(path.join(fork, "themes/merchant"))
    commit(fork, "Merchant customization")
    await writeFile(path.join(upstream, "core.txt"), "updated core\n")
    await writeFile(
      path.join(upstream, "package.json"),
      '{"private":true,"type":"module"}'
    )
    const updated = commit(upstream, "Compatible core update")
    const audit = await auditUpstream({ cwd: upstream, base })
    assert.deepEqual(audit.forbidden, [])
    assert.deepEqual(audit.sharedChanges, ["package.json"])
    git(fork, "fetch", "origin")
    git(fork, "merge", "--no-edit", updated)
    assert.deepEqual(await readFile(authored), before)
    assert.deepEqual(
      await snapshot(path.join(fork, "themes/merchant")),
      themeBefore
    )
    // This path is inside the freshly created fixture, never the real workspace.
    const generated = path.join(fork, "packages/themes/src/generated")
    await rm(generated, { recursive: true })
    await Promise.all(Array.from({ length: 4 }, () => syncThemes(fork)))
    const catalog = await readFile(path.join(generated, "catalog.ts"), "utf8")
    assert.match(catalog, /custom-themes\/merchant\/manifest/)
    await syncThemes(fork)
    assert.equal(
      await readFile(path.join(generated, "catalog.ts"), "utf8"),
      catalog
    )
    assert.deepEqual(await readFile(authored), before)
    assert.deepEqual(
      await snapshot(path.join(fork, "themes/merchant")),
      themeBefore
    )
    assert.deepEqual(await snapshot(legacyFolder), legacyBefore)
    await mkdir(path.join(fork, "node_modules/@workspace"), { recursive: true })
    await symlink(
      path.join(root, "packages/theme-contract"),
      path.join(fork, "node_modules/@workspace/theme-contract"),
      "junction"
    )
    await symlink(
      path.join(fork, "themes"),
      path.join(fork, "node_modules/@workspace/custom-themes"),
      "junction"
    )
    const { customCatalog } = await import(
      pathToFileURL(path.join(generated, "catalog.ts")).href
    )
    const load = createThemeLoader(customCatalog, {
      merchant: () => loadModule(path.join(fork, "themes/merchant/theme.tsx")),
      [legacy.manifest.id]: async () => ({ theme: legacy }),
    })
    const modern = await load("merchant")
    assert.equal(modern.kind, "defined")
    const old = await load(legacy.manifest.id)
    assert.equal(old.kind, "legacy")
    const appRequire = createRequire(
      path.join(root, "apps/storefront/package.json")
    )
    const { createElement: h } = appRequire("react")
    const { renderToStaticMarkup } = appRequire("react-dom/server")
    const modernEntry = customCatalog.find((entry) => entry.kind === "defined")
    const rendered = renderToStaticMarkup(
      h(modern.theme.pages.home, {
        store: { name: "Preserved merchant" },
        locale: "en",
        direction: "ltr",
        settings: modernEntry.defaultSettings,
        images: {},
        params: {},
        messages: modern.theme.definition.messages.en.strings,
        data: {
          profile: { name: "Preserved merchant" },
          categories: { items: [], next: null },
          products: { items: [], next: null },
        },
        slots: {},
      })
    )
    assert.match(rendered, /<h1 class="text-6xl">Preserved merchant<\/h1>/)
    assert.match(
      renderToStaticMarkup(
        h(old.theme.Home, {
          store: { name: "Preserved legacy", locale: "en", direction: "ltr" },
          content: "Core content",
        })
      ),
      /<h1>Preserved legacy<\/h1>Core content/
    )
    const legacyRequirements = {
      pageIds: ["home", "login", "register", "account"],
      locales: ["en"],
      availableSources: [
        "store-profile",
        "customer-menu",
        "customer-login",
        "customer-register",
        "customer-account",
      ],
      requiredSlots: {
        login: ["customer-login"],
        register: ["customer-register"],
        account: ["customer-account"],
      },
    }
    for (const entry of customCatalog) {
      const requirements =
        entry.kind === "defined" ? themeSiteRequirements : legacyRequirements
      assert.deepEqual(
        checkRegisteredThemeForSite(entry, requirements, entry.defaultSettings),
        []
      )
      assert.ok(
        checkRegisteredThemeForSite(
          entry,
          {
            ...requirements,
            pageIds: [...requirements.pageIds, "unimplemented"],
          },
          entry.defaultSettings
        ).some((issue) => issue.code === "MISSING_PAGE")
      )
    }
    assert.equal(git(fork, "ls-files", "packages/themes/src/generated"), "")
    assert.equal(git(fork, "status", "--porcelain"), "")

    await writeFile(
      path.join(upstream, "themes/package.json"),
      '{"name":"modified-by-upstream"}'
    )
    commit(upstream, "Forbidden ownership change")
    assert.deepEqual(
      (await auditUpstream({ cwd: upstream, base: updated })).forbidden,
      ["themes/package.json"]
    )
    assert.deepEqual(
      (
        await auditUpstream({
          cwd: upstream,
          base: updated,
          repository: "merchant/store",
        })
      ).forbidden,
      []
    )
    git(fork, "add", "--force", "packages/themes/src/generated/catalog.ts")
    assert.deepEqual(
      (await auditUpstream({ cwd: fork, base, repository: "merchant/store" }))
        .trackedGenerated,
      ["packages/themes/src/generated/catalog.ts"]
    )
  } finally {
    // mkdtemp returns an absolute directory under the known temporary root.
    assert.ok(fixture.startsWith(path.join(tmpdir(), "storeapp-upstream-")))
    await rm(fixture, { recursive: true, force: true })
  }
})
