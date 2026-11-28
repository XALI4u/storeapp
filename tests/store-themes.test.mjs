import assert from "node:assert/strict"
import test from "node:test"
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  writeFile,
  symlink,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { createRequire } from "node:module"
import { createServer } from "node:http"
import { randomUUID } from "node:crypto"
import { createTheme, syncThemes } from "../scripts/themes.mjs"
import { checkThemeSources } from "../scripts/check-themes.mjs"

const require = createRequire(
  new URL("../apps/admin/package.json", import.meta.url)
)
const load = (name) => import(pathToFileURL(require.resolve(name)).href)
const { parseThemeSettings, validateThemeManifest, validateThemeLayout } =
  await load("@workspace/theme-contract")
const { defaultSettings, validateThemeForSite } = await load(
  "@workspace/theme-contract/definition"
)
const { themeSiteRequirements } = await load("@workspace/themes/site")
const {
  isRevalidationAuthorized,
  readRevalidationTarget,
  requestThemeRevalidation,
} = await load("@workspace/themes/revalidation")

test("settings and manifest reject unsupported values", () => {
  assert.deepEqual(parseThemeSettings({ accent: "#abcdef" }), {
    accent: "#abcdef",
  })
  for (const value of [
    null,
    [],
    { accent: "url(https://example.com)" },
    { accent: "#abc" },
    { accent: "#123456", css: "body{}" },
  ])
    assert.throws(() => parseThemeSettings(value))
  assert.throws(() =>
    validateThemeManifest({ id: "../bad", contractVersion: 1, messages: {} })
  )
  assert.throws(() =>
    validateThemeManifest({ id: "valid", contractVersion: 1, messages: {} })
  )
  assert.throws(() => validateThemeLayout({ root: "anything" }))
})

test("theme page boundaries reject request access and keep client interaction in components", async () => {
  const workspace = await mkdtemp(
    path.join(tmpdir(), "storeapp-theme-boundaries-")
  )
  try {
    await mkdir(path.join(workspace, "themes"))
    await createTheme("boundary-test", workspace)
    const folder = path.join(workspace, "themes/boundary-test")
    await mkdir(path.join(folder, "components"))
    await mkdir(path.join(folder, "pages"))
    const bad = path.join(folder, "components/bad.tsx")
    for (const source of [
      'import { cookies as read } from "next/headers"; export async function User(){ return (await read()).get("session") }',
      'export { getDatabase } from "@workspace/database/server"',
      'export { Button } from "@workspace/ui/components/button"',
      'export { service } from "@workspace/future-commerce/server"',
      'const auth = require("@workspace/auth/server")',
      'export const load = () => import("next/server")',
      'export const load = () => fetch("https://example.test")',
      "export const secret = process.env.SECRET",
      'export { anything } from "../../../apps/storefront/server/private"',
      'export async function action(){ "use server"; }',
      'export async function cached(){ "use cache"; }',
      "export function Page(){return <body>Nested document</body>}",
    ]) {
      await writeFile(bad, source)
      await assert.rejects(
        checkThemeSources(workspace),
        /Theme boundary violation/
      )
    }
    await writeFile(
      bad,
      '"use client"; import { useState } from "react"; export function Toggle(){const [value,setValue]=useState(false);return <button onClick={()=>setValue(!value)}>{String(value)}</button>}'
    )
    await checkThemeSources(workspace)
    await writeFile(
      path.join(folder, "pages/home.tsx"),
      '"use client"; export function Home(){return null}'
    )
    await assert.rejects(
      checkThemeSources(workspace),
      /page entry points must remain Server Components/
    )
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
})

test("generator creates a complete registered theme without overwriting custom work", async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), "storeapp-themes-"))
  try {
    await mkdir(path.join(workspace, "themes"))
    await mkdir(path.join(workspace, "themes/.turbo"))
    await mkdir(path.join(workspace, "themes/node_modules"))
    for (const name of [
      "../bad",
      "C:/bad",
      "con",
      "canvas",
      "constructor",
      "a.b",
      "a b",
    ])
      await assert.rejects(createTheme(name, workspace))
    await createTheme("my-theme", workspace)
    const folder = path.join(workspace, "themes/my-theme")
    assert.match(
      await readFile(path.join(folder, "theme.tsx"), "utf8"),
      /function Home/
    )
    assert.match(
      await readFile(
        path.join(workspace, "packages/themes/src/generated/loaders.ts"),
        "utf8"
      ),
      /@workspace\/custom-themes\/my-theme\/theme/
    )
    assert.match(
      await readFile(
        path.join(workspace, "packages/themes/src/generated/styles.css"),
        "utf8"
      ),
      /my-theme\/styles.css/
    )
    await symlink(
      path.resolve("themes/node_modules"),
      path.join(workspace, "node_modules"),
      "junction"
    )
    const { definition } = await import(
      pathToFileURL(path.join(folder, "manifest.ts")).href
    )
    assert.equal(Object.hasOwn(definition, "contractVersion"), false)
    assert.deepEqual(
      Object.keys(definition.pages).sort(),
      [...themeSiteRequirements.pageIds].sort()
    )
    assert.equal(
      validateThemeForSite(
        definition,
        themeSiteRequirements,
        defaultSettings(definition)
      ).ok,
      true
    )
    await assert.rejects(readFile(path.join(workspace, "themes/site.ts")), {
      code: "ENOENT",
    })
    const ts = require("typescript")
    // Use the fork's actual configuration, including the shared core preset.
    await writeFile(
      path.join(workspace, "themes/tsconfig.json"),
      await readFile("themes/tsconfig.json")
    )
    const config = ts.getParsedCommandLineOfConfigFile(
      path.join(workspace, "themes/tsconfig.json"),
      {},
      {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic(error) {
          throw new Error(
            ts.flattenDiagnosticMessageText(error.messageText, "\n")
          )
        },
      }
    )
    const program = ts.createProgram(config.fileNames, config.options)
    assert.deepEqual(
      ts
        .getPreEmitDiagnostics(program)
        .map((error) =>
          ts.flattenDiagnosticMessageText(error.messageText, "\n")
        ),
      []
    )
    const uiRequire = createRequire(
      new URL("../packages/ui/package.json", import.meta.url)
    )
    const pluginPath = uiRequire.resolve("@tailwindcss/postcss")
    const postcss = createRequire(pluginPath)("postcss")
    const tailwind = uiRequire("@tailwindcss/postcss")
    await mkdir(path.join(folder, "components"))
    const probe = path.join(folder, "components/css-probe.tsx")
    await writeFile(
      probe,
      'export const Probe = () => <div className="grid-cols-[13rem_1fr]" />'
    )
    const css = await postcss([tailwind()]).process(
      `@import "${path.resolve("packages/ui/node_modules/tailwindcss/index.css").replaceAll("\\", "/")}";\n@source "${folder.replaceAll("\\", "/")}";`,
      { from: path.join(workspace, "probe.css") }
    )
    assert.match(css.css, /grid-template-columns:\s*13rem 1fr/)
    await writeFile(
      path.join(folder, "components/store-heading.tsx"),
      "custom work"
    )
    await assert.rejects(createTheme("my-theme", workspace))
    assert.equal(
      await readFile(path.join(folder, "components/store-heading.tsx"), "utf8"),
      "custom work"
    )
    await mkdir(path.join(workspace, "themes/incomplete"))
    await assert.rejects(syncThemes(workspace), /Incomplete theme/)
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
})

test("invalidation credentials and target configuration fail closed", () => {
  const secret = "ab".repeat(32)
  assert.equal(isRevalidationAuthorized(null, secret), false)
  assert.equal(
    isRevalidationAuthorized(`Bearer ${"cd".repeat(32)}`, secret),
    false
  )
  assert.equal(isRevalidationAuthorized(`Bearer ${secret}`, secret), true)
  const env = {
    STOREFRONT_URL: "https://store.example",
    THEME_REVALIDATION_SECRET: secret,
    THEME_REVALIDATION_TIMEOUT_MS: "1000",
    NODE_ENV: "production",
  }
  assert.equal(
    readRevalidationTarget(env).url.pathname,
    "/api/themes/revalidate"
  )
  for (const patch of [
    { STOREFRONT_URL: "http://store.example" },
    { STOREFRONT_URL: "https://user:pass@store.example" },
    { STOREFRONT_URL: "https://store.example/path" },
    { THEME_REVALIDATION_TIMEOUT_MS: "0" },
    { THEME_REVALIDATION_SECRET: "short" },
  ])
    assert.throws(() => readRevalidationTarget({ ...env, ...patch }))
})

test("invalidation transport reports failures and permits retry without rewriting selection", async () => {
  let status = 503
  const secret = "ab".repeat(32)
  const server = createServer((request, response) => {
    assert.equal(request.method, "POST")
    assert.equal(request.headers.authorization, `Bearer ${secret}`)
    response.writeHead(status).end()
  })
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  try {
    const target = {
      url: new URL(
        `http://127.0.0.1:${server.address().port}/api/themes/revalidate`
      ),
      secret,
      timeout: 1000,
    }
    await assert.rejects(requestThemeRevalidation(target))
    status = 204
    await requestThemeRevalidation(target)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test("MongoDB: selection, retained settings, concurrent updates and revision acknowledgements", async () => {
  const uri = process.env.MONGODB_TEST_URI
  assert.match(
    uri ?? "",
    /^mongodb:\/\/(?:localhost|127\.0\.0\.1):\d+\/$/,
    "Use a local MONGODB_TEST_URI from the development environment"
  )
  const { getDatabase } = await load("@workspace/database/server")
  const {
    readPresentation,
    readStoreProfile,
    StoreNotReadyError,
    initializePresentation,
    activatePresentation,
    acknowledgePresentation,
  } = await load("@workspace/database/store")
  const { INSTALLATION_COLLECTION, INSTALLATION_KEY } = await load(
    "@workspace/database/store-contract"
  )
  const name = `storeapp_theme_test_${randomUUID().replaceAll("-", "")}`
  const { client, db } = getDatabase({
    uri,
    name,
  })
  try {
    await assert.rejects(readPresentation(db), /THEMES_NOT_INITIALIZED/)
    await assert.rejects(
      readStoreProfile(db),
      (error) =>
        error instanceof StoreNotReadyError && error.reason === "installation"
    )
    await assert.rejects(
      initializePresentation(db, { activeTheme: "fixture-one", settings: {} }),
      /STORE_NOT_CONFIGURED/
    )
    await db.collection(INSTALLATION_COLLECTION).insertOne({
      key: INSTALLATION_KEY,
      status: "complete",
      storeName: "Fixture",
    })
    await assert.rejects(
      readPresentation(db),
      (error) => error instanceof StoreNotReadyError && error.reason === "theme"
    )
    await db
      .collection(INSTALLATION_COLLECTION)
      .updateOne({ key: INSTALLATION_KEY }, { $set: { storeName: null } })
    await assert.rejects(
      readStoreProfile(db),
      (error) =>
        !(error instanceof StoreNotReadyError) &&
        error.message === "INVALID_STORE_PROFILE"
    )
    await db
      .collection(INSTALLATION_COLLECTION)
      .updateOne({ key: INSTALLATION_KEY }, { $set: { storeName: "Fixture" } })
    await initializePresentation(db, {
      activeTheme: "fixture-one",
      settings: { "fixture-one": { accent: "#123456" } },
    })
    const first = await activatePresentation(db, "fixture-two", {
      accent: "#abcdef",
    })
    await initializePresentation(db, {
      activeTheme: "fixture-one",
      settings: {},
    })
    assert.equal((await readPresentation(db)).activeTheme, "fixture-two")
    await Promise.all([
      activatePresentation(db, "fixture-one", { accent: "#111111" }),
      activatePresentation(db, "fixture-two", { accent: "#222222" }),
    ])
    await acknowledgePresentation(db, first)
    let state = await readPresentation(db)
    assert.equal(state.revalidationPending, true)
    assert.equal(state.settings["fixture-one"].accent, "#111111")
    assert.equal(state.settings["fixture-two"].accent, "#222222")
    assert.equal(state.revision, 3)
    await acknowledgePresentation(db, state.revision)
    state = await readPresentation(db)
    assert.equal(state.revalidationPending, false)
    const { readReadyMedia } = await load("@workspace/database/media")
    const readyId = randomUUID(),
      pendingId = randomUUID()
    await db.collection("storeMedia").insertMany([
      {
        _id: readyId,
        state: "ready",
        key: "fixture/image",
        width: 24,
        height: 16,
        createdBy: "private-owner",
        digest: "private-digest",
      },
      {
        _id: pendingId,
        state: "pending",
        key: "fixture/pending",
        width: 24,
        height: 16,
      },
    ])
    assert.deepEqual(await readReadyMedia(db, [readyId, pendingId]), [
      { _id: readyId, key: "fixture/image", width: 24, height: 16 },
    ])
    assert.deepEqual(await readReadyMedia(db, []), [])
    const { mutateTheme } =
      await import("../apps/admin/features/themes/mutations.ts")
    const { connectDatabase } = await load("@workspace/database/server")
    const secondaryUri = new URL(uri)
    secondaryUri.searchParams.set("readPreference", "secondaryPreferred")
    const secondary = await connectDatabase({ uri: secondaryUri.href, name })
    try {
      const form = new FormData()
      form.set("theme", "canvas")
      form.set("revision", String(state.revision))
      form.set("setting:accent", "#123456")
      form.set("setting:typography", "sans")
      form.set("setting:artwork", `media:${readyId}`)
      form.set("setting:show-menu", "true")
      assert.equal(
        await mutateTheme(secondary.db, "save", form, async () => {}),
        "saved"
      )
      assert.deepEqual((await readPresentation(db)).settings.canvas.artwork, {
        kind: "media",
        id: readyId,
      })
    } finally {
      await secondary.client.close()
    }
  } finally {
    // Only the generated temporary database owned by this test is dropped.
    await db.dropDatabase()
    await client.close()
  }
})
