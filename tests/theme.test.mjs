import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
import vm from "node:vm"
import test from "node:test"

const require = createRequire(
  new URL("../apps/admin/package.json", import.meta.url)
)
const React = require("react")
const ts = require("typescript")
const { renderToString } = require("react-dom/server")

for (const entry of ["CommonJS", "ESM"]) {
  test(`${entry}: SSR retains one executable bootstrap and applies the saved/system theme`, async () => {
    const { ThemeProvider } =
      entry === "CommonJS"
        ? require("next-themes")
        : await import(
            pathToFileURL(
              require.resolve("next-themes").replace(/index\.js$/, "index.mjs")
            ).href
          )
    const html = renderToString(
      React.createElement(
        ThemeProvider,
        {
          attribute: "class",
          defaultTheme: "system",
          enableSystem: true,
        },
        React.createElement(
          ThemeProvider,
          null,
          React.createElement("main", null, "Fixture")
        )
      )
    )
    assert.equal((html.match(/<script\b/g) ?? []).length, 1)
    assert.ok(html.indexOf("<script") < html.indexOf("<main"))
    const script = html.match(/<script\b([^>]*)>([\s\S]*?)<\/script>/)
    assert.ok(script)
    assert.ok(!script[1].includes("application/json"))
    for (const [saved, systemDark, expected] of [
      ["dark", false, "dark"],
      ["light", true, "light"],
      ["system", true, "dark"],
      [null, false, "light"],
    ]) {
      const classes = new Set(["font-sans"])
      const root = {
        classList: {
          remove: (...names) => names.forEach((name) => classes.delete(name)),
          add: (name) => classes.add(name),
        },
        style: {},
      }
      vm.runInNewContext(script[2], {
        document: { documentElement: root },
        window: { matchMedia: () => ({ matches: systemDark }) },
        localStorage: { getItem: () => saved },
      })
      assert.ok(classes.has(expected))
      assert.ok(classes.has("font-sans"))
      assert.equal(root.style.colorScheme, expected)
    }
  })
}

for (const app of ["admin", "storefront"]) {
  const appRequire = createRequire(
    new URL(`../apps/${app}/package.json`, import.meta.url)
  )
  const commonJs = appRequire.resolve("next-themes")
  for (const entry of [commonJs, commonJs.replace(/index\.js$/, "index.mjs")]) {
    test(`${app}: ${entry.endsWith(".mjs") ? "ESM" : "CommonJS"} omits the bootstrap on client remount`, () => {
      const { outputText } = ts.transpileModule(readFileSync(entry, "utf8"), {
        fileName: "theme-package.js",
        compilerOptions: { module: ts.ModuleKind.CommonJS, allowJs: true },
      })
      const module = { exports: {} }
      vm.runInNewContext(outputText, {
        module,
        exports: module.exports,
        require(name) {
          return name === "react"
            ? {
                ...React,
                useSyncExternalStore: (_subscribe, getSnapshot) =>
                  getSnapshot(),
              }
            : appRequire(name)
        },
      })
      const html = renderToString(
        React.createElement(module.exports.ThemeProvider, null, "Fixture")
      )
      assert.equal(html, "Fixture")
    })
  }
}
