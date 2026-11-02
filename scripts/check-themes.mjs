import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { builtinModules, createRequire } from "node:module"
const require = createRequire(import.meta.url)
const ts = require("typescript")
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const builtins = new Set(
  builtinModules.map((name) => name.replace(/^node:/, ""))
)

/** Build-time architecture check, not a sandbox for untrusted theme code. */
export async function checkThemeSources(workspace = root) {
  const folders = []
  for (const parent of [
    path.join(workspace, "packages/themes/src"),
    path.join(workspace, "themes"),
  ]) {
    const entries = await readdir(parent, { withFileTypes: true }).catch(
      (error) => {
        if (error.code === "ENOENT") return []
        throw error
      }
    )
    for (const entry of entries) {
      if (
        entry.name.startsWith(".") ||
        ["node_modules", "generated"].includes(entry.name)
      )
        continue
      if (entry.isSymbolicLink())
        throw new Error(`Theme source symlink is not supported: ${entry.name}`)
      if (entry.isDirectory()) folders.push(path.join(parent, entry.name))
    }
  }
  for (const folder of folders) await inspect(folder, folder)
}

async function inspect(directory, themeRoot) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue
    const file = path.join(directory, entry.name)
    if (entry.isSymbolicLink())
      throw new Error(`Theme source symlink is not supported: ${file}`)
    if (entry.isDirectory()) {
      await inspect(file, themeRoot)
      continue
    }
    if (!/\.[cm]?[jt]sx?$/.test(entry.name)) continue
    const source = ts.createSourceFile(
      file,
      await readFile(file, "utf8"),
      ts.ScriptTarget.Latest,
      true
    )
    const relative = path.relative(themeRoot, file).replaceAll("\\", "/")
    const fail = (reason) => {
      throw new Error(`Theme boundary violation in ${file}: ${reason}`)
    }
    const directives = source.statements
      .filter(ts.isExpressionStatement)
      .filter((node) => ts.isStringLiteral(node.expression))
      .map((node) => node.expression.text)
    const client = directives.includes("use client")
    if (
      client &&
      (relative === "theme.tsx" ||
        relative === "layout.ts" ||
        relative.startsWith("pages/"))
    )
      fail(
        "page entry points must remain Server Components; put interactive client components under components/"
      )
    if (
      directives.some(
        (value) => value.startsWith("use cache") || value === "use server"
      )
    )
      fail("core owns caching and server actions")
    const moduleName = (name) => {
      if (!ts.isStringLiteralLike(name))
        fail("computed imports cannot be checked")
      const value = name.text
      if (
        value.startsWith("node:") ||
        builtins.has(value) ||
        /^(next\/(headers|server|cache)|@workspace\/(auth|database|themes)(\/|$))/.test(
          value
        ) ||
        value.startsWith("@/")
      )
        fail(`request/data access is owned by core (${value})`)
      if (value === "next/navigation" && !client)
        fail("server page routing is owned by core")
      if (path.isAbsolute(value))
        fail("absolute filesystem imports are not allowed")
      if (value.startsWith(".")) {
        const target = path.relative(
          themeRoot,
          path.resolve(path.dirname(file), value)
        )
        if (
          target === ".." ||
          target.startsWith(`..${path.sep}`) ||
          path.isAbsolute(target)
        )
          fail("relative imports must remain inside this theme")
      }
    }
    const visit = (node) => {
      if (
        (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
        ts.isIdentifier(node.tagName) &&
        ["html", "body", "main"].includes(node.tagName.text)
      )
        fail("document and main landmarks are owned by core")
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier
      )
        moduleName(node.moduleSpecifier)
      if (
        ts.isImportEqualsDeclaration(node) &&
        ts.isExternalModuleReference(node.moduleReference) &&
        node.moduleReference.expression
      )
        moduleName(node.moduleReference.expression)
      if (ts.isCallExpression(node)) {
        if (
          node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) &&
            node.expression.text === "require")
        ) {
          if (!node.arguments[0]) fail("missing import target")
          moduleName(node.arguments[0])
        }
        if (
          ts.isIdentifier(node.expression) &&
          node.expression.text === "fetch"
        )
          fail("load page data through core contracts")
      }
      if (ts.isIdentifier(node) && node.text === "process")
        fail("environment settings are owned by core")
      if (
        ts.isExpressionStatement(node) &&
        ts.isStringLiteral(node.expression) &&
        (node.expression.text === "use server" ||
          node.expression.text.startsWith("use cache"))
      )
        fail("core owns caching and server actions")
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
}
