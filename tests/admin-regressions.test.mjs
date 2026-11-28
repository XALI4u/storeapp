import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import vm from "node:vm"
import test from "node:test"

const require = createRequire(
  new URL("../apps/admin/package.json", import.meta.url)
)
const ts = require("typescript")
const {
  unstable_doesMiddlewareMatch,
} = require("next/experimental/testing/server")

test("admin CSS includes shell and page utilities without scanning storefront themes", async () => {
  const from = fileURLToPath(
    new URL("../apps/admin/app/globals.css", import.meta.url)
  )
  const tailwind = require("@tailwindcss/postcss")
  const postcss = createRequire(require.resolve("@tailwindcss/postcss"))(
    "postcss"
  )
  const { css } = await postcss([tailwind({ optimize: false })]).process(
    readFileSync(from, "utf8"),
    { from }
  )

  assert.ok(css.includes(".rounded-frame"), "missing admin shell frame")
  assert.ok(css.includes(".bg-accent-gradient"), "missing admin sidebar brand")
  assert.ok(css.includes(".md\\:p-6"), "missing responsive page padding")
  assert.match(css, /height:\s*calc\(100svh\s*-\s*var\(--shell-gap\)/)
  assert.doesNotMatch(
    css,
    /grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(18rem,\s*22rem\)/
  )
})

test("admin session gates the shell and rechecks grants", async () => {
  const source = readFileSync(
    new URL(
      "../apps/admin/features/auth/components/admin-session.tsx",
      import.meta.url
    ),
    "utf8"
  )
  let status = "forbidden"
  const denied = () => null
  const redirectSignal = new Error("redirect")
  const modules = {
    "react/jsx-runtime": require("react/jsx-runtime"),
    "../server": {
      getAdminAccess: async () => ({ status }),
      getSessionRefreshInterval: () => 3600,
    },
    "@workspace/i18n/server": { getLocale: async () => "ar" },
    "@/i18n/navigation": {
      redirect: ({ href }) => {
        assert.equal(href, "/login")
        throw redirectSignal
      },
    },
    "@/config/routes": { routes: { login: "/login" } },
    "./session-refresh": { SessionRefresh: () => null },
    "./access-denied": { AccessDenied: denied },
  }
  const context = {
    exports: {},
    require: (name) => {
      assert.ok(name in modules, name)
      return modules[name]
    },
  }
  vm.runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    context
  )
  const shell = require("react").createElement("aside", null, "protected-shell")
  const render = () => context.exports.AdminSession({ children: shell })
  assert.equal((await render()).type, denied)
  assert.equal((await render()).props.children, undefined)
  status = "authorized"
  assert.equal((await render()).props.children[1], shell)
  status = "forbidden"
  assert.equal((await render()).type, denied)
  status = "unauthenticated"
  await assert.rejects(render(), (error) => error === redirectSignal)
})

test("permission choices remain visible after a grant is removed", () => {
  const { CAPABILITIES } = require("@workspace/auth/access")
  const source = readFileSync(
    new URL(
      "../apps/admin/features/identity/components/permission-fields.tsx",
      import.meta.url
    ),
    "utf8"
  )
  const modules = {
    react: { useState: (initial) => [initial, () => {}] },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "@workspace/auth/access": { CAPABILITIES },
    "@workspace/i18n": { useTranslations: () => (key) => key },
    "@workspace/ui/components/checkbox": { Checkbox: () => null },
    "@workspace/ui/components/label": { Label: () => null },
  }
  const context = {
    exports: {},
    require: (name) => {
      assert.ok(name in modules, name)
      return modules[name]
    },
  }
  vm.runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    context
  )
  const all = Object.values(CAPABILITIES)
  for (const editable of [all, [CAPABILITIES.access], []]) {
    const rows = context.exports.PermissionFields({
      granted: [CAPABILITIES.access],
      editable,
      labels: Object.fromEntries(
        all.map((capability) => [capability, capability])
      ),
    })
    assert.equal(rows.length, all.length)
    for (const row of rows) {
      const checkbox = row.props.children[0].props
      assert.equal(checkbox.checked, checkbox.value === CAPABILITIES.access)
      assert.equal(checkbox.disabled, !editable.includes(checkbox.value))
    }
  }
})

test("locale proxy includes API key pages but excludes service segments", () => {
  for (const app of ["admin", "storefront"]) {
    const source = readFileSync(
      new URL(`../apps/${app}/proxy.ts`, import.meta.url),
      "utf8"
    )
    const matcher = JSON.parse(
      source.match(/matcher:\s*("(?:\\.|[^"\\])*")/)[1]
    )
    for (const url of [
      "/",
      "/api-keys",
      "/api-keys?offset=20",
      "/users",
      "/users/account-id",
    ]) {
      assert.equal(
        unstable_doesMiddlewareMatch({
          config: { matcher },
          nextConfig: {},
          url,
        }),
        true,
        `${app}: ${url}`
      )
    }
    for (const url of [
      "/api",
      "/api/auth/get-session",
      "/trpc/query",
      "/_next/static/file.js",
      "/favicon.ico",
    ]) {
      assert.equal(
        unstable_doesMiddlewareMatch({
          config: { matcher },
          nextConfig: {},
          url,
        }),
        false,
        `${app}: ${url}`
      )
    }
  }
})

for (const app of ["admin", "storefront"]) {
  test(`${app}: theme shortcut ignores incomplete/composing events and editable targets`, () => {
    const source = readFileSync(
      new URL(`../apps/${app}/components/theme-provider.tsx`, import.meta.url),
      "utf8"
    )
    const compiled = ts.transpileModule(source + "\nexport { ThemeHotkey }", {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText
    let listener, cleanup
    const changes = []
    class HTMLElement {}
    const context = {
      exports: {},
      HTMLElement,
      require(name) {
        if (name === "react")
          return {
            useEffect(effect) {
              cleanup = effect()
            },
          }
        if (name === "next-themes")
          return {
            useTheme: () => ({
              resolvedTheme: "light",
              setTheme: (value) => changes.push(value),
            }),
          }
        if (name === "react/jsx-runtime") return {}
        throw new Error(`Unexpected import ${name}`)
      },
      window: {
        addEventListener(name, callback) {
          assert.equal(name, "keydown")
          listener = callback
        },
        removeEventListener(name, callback) {
          assert.equal(name, "keydown")
          assert.equal(callback, listener)
        },
      },
    }
    vm.runInNewContext(compiled, context)
    context.exports.ThemeHotkey()
    const input = Object.assign(new HTMLElement(), { tagName: "INPUT" })
    for (const event of [
      {},
      { key: null },
      { key: 1 },
      { key: "x" },
      { key: "d", isComposing: true },
      { key: "d", repeat: true },
      { key: "d", ctrlKey: true },
      { key: "d", target: input },
    ])
      listener(event)
    assert.deepEqual(changes, [])
    listener({ key: "d" })
    listener({ key: "D" })
    assert.deepEqual(changes, ["dark", "dark"])
    cleanup()
  })
}
