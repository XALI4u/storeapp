import { readdir, readFile, realpath } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { builtinModules, createRequire } from "node:module"
const require = createRequire(import.meta.url)
const ts = require("typescript")
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const builtins = new Set(
  builtinModules.map((name) => name.replace(/^node:/, ""))
)
// Theme code consumes presentation contracts, UI and translation APIs. New core
// services remain inaccessible until their public presentation adapter is designed.
const themePackages = new Set([
  "@workspace/theme-contract",
  "@workspace/ui",
  "@workspace/i18n",
])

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
  for (const folder of folders) {
    await inspect(folder, folder)
    await inspectManifestData(
      path.join(folder, "manifest.ts"),
      folder,
      new Set()
    )
  }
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
        relative === "manifest.ts" ||
        relative === "layout.ts" ||
        relative.startsWith("pages/") ||
        relative.startsWith("layouts/") ||
        relative.startsWith("fragments/"))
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
        value.startsWith("@workspace/") &&
        !themePackages.has(value.split("/").slice(0, 2).join("/"))
      )
        fail(`request/data access is owned by core (${value})`)
      if (
        value.startsWith("node:") ||
        builtins.has(value) ||
        /^(next\/(headers|server|cache)|@workspace\/(auth|database|themes|storage)(\/|$)|mongodb(\/|$)|better-auth(\/|$)|@aws-sdk\/)/.test(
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

// Catalog imports execute in admin and tooling. Only literal data, local data
// modules and the contract's validation helper may be reachable from a manifest.
export async function inspectManifestData(
  file,
  themeRoot,
  seen = new Set(),
  kind = "manifest"
) {
  if (seen.has(file)) return
  seen.add(file)
  const relativeReal = path.relative(
    await realpath(themeRoot),
    await realpath(file)
  )
  if (relativeReal.startsWith("..") || path.isAbsolute(relativeReal))
    throw new Error("Data import escapes its owner directory")
  const content = await readFile(file, "utf8")
  const fail = (reason) => {
    throw new Error(
      `Theme boundary violation in ${file}: ${kind} must contain only data (${reason})`
    )
  }
  if (file.endsWith(".json")) {
    try {
      JSON.parse(content)
    } catch {
      fail("invalid JSON")
    }
    return
  }
  const source = ts.createSourceFile(
    file,
    content,
    ts.ScriptTarget.Latest,
    true
  )
  const helpers = new Set()
  const values = new Set()
  const dependencies = []
  const pure = (node) => {
    if (
      ts.isStringLiteralLike(node) ||
      ts.isNumericLiteral(node) ||
      [
        ts.SyntaxKind.TrueKeyword,
        ts.SyntaxKind.FalseKeyword,
        ts.SyntaxKind.NullKeyword,
      ].includes(node.kind)
    )
      return true
    if (ts.isIdentifier(node)) return values.has(node.text)
    if (
      ts.isParenthesizedExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isSatisfiesExpression(node) ||
      ts.isTypeAssertionExpression(node)
    )
      return pure(node.expression)
    if (
      ts.isPrefixUnaryExpression(node) &&
      [ts.SyntaxKind.MinusToken, ts.SyntaxKind.PlusToken].includes(
        node.operator
      )
    )
      return ts.isNumericLiteral(node.operand)
    if (ts.isArrayLiteralExpression(node)) return node.elements.every(pure)
    if (ts.isObjectLiteralExpression(node))
      return node.properties.every((property) =>
        ts.isPropertyAssignment(property)
          ? !ts.isComputedPropertyName(property.name) &&
            pure(property.initializer)
          : ts.isShorthandPropertyAssignment(property)
            ? values.has(property.name.text)
            : ts.isSpreadAssignment(property) && pure(property.expression)
      )
    return (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      helpers.has(node.expression.text) &&
      node.arguments.length === 1 &&
      pure(node.arguments[0])
    )
  }
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause
      if (clause?.isTypeOnly) continue
      const bindings = clause?.namedBindings
      const elements =
        bindings && ts.isNamedImports(bindings)
          ? bindings.elements.filter((element) => !element.isTypeOnly)
          : []
      if (
        clause &&
        !clause.name &&
        bindings &&
        ts.isNamedImports(bindings) &&
        !elements.length
      )
        continue
      const target = statement.moduleSpecifier.text
      if (
        target ===
          (kind === "site"
            ? "@workspace/theme-contract/routing"
            : "@workspace/theme-contract/definition") &&
        elements.length &&
        !clause.name
      ) {
        for (const element of elements) {
          if (
            (element.propertyName?.text ?? element.name.text) !==
            (kind === "site" ? "defineSite" : "defineTheme")
          )
            fail("non-data helper")
          helpers.add(element.name.text)
        }
        continue
      }
      if (
        !target.startsWith(".") ||
        !clause ||
        (bindings && !ts.isNamedImports(bindings))
      )
        fail("runtime import")
      const resolved = path.resolve(path.dirname(file), target)
      const relative = path.relative(themeRoot, resolved)
      if (
        relative === ".." ||
        relative.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relative)
      )
        fail("data import outside theme")
      let dependency
      for (const candidate of [
        resolved,
        `${resolved}.ts`,
        `${resolved}.json`,
      ]) {
        try {
          await readFile(candidate)
          dependency = candidate
          break
        } catch (error) {
          if (!["ENOENT", "EISDIR"].includes(error.code)) throw error
        }
      }
      if (!dependency) fail("missing data import")
      dependencies.push(dependency)
      if (clause.name) values.add(clause.name.text)
      for (const element of elements) values.add(element.name.text)
      continue
    }
    if (
      ts.isTypeAliasDeclaration(statement) ||
      ts.isInterfaceDeclaration(statement) ||
      ts.isEmptyStatement(statement)
    )
      continue
    if (ts.isExportDeclaration(statement) && statement.isTypeOnly) continue
    if (
      ts.isVariableStatement(statement) &&
      statement.declarationList.flags & ts.NodeFlags.Const
    ) {
      for (const declaration of statement.declarationList.declarations) {
        if (
          !ts.isIdentifier(declaration.name) ||
          !declaration.initializer ||
          !pure(declaration.initializer)
        )
          fail("non-literal value")
        values.add(declaration.name.text)
      }
      continue
    }
    if (ts.isExportAssignment(statement) && pure(statement.expression)) continue
    if (
      ts.isExportDeclaration(statement) &&
      !statement.moduleSpecifier &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause) &&
      statement.exportClause.elements.every((element) =>
        values.has(element.propertyName?.text ?? element.name.text)
      )
    )
      continue
    fail("executable statement")
  }
  for (const dependency of dependencies)
    await inspectManifestData(dependency, themeRoot, seen, kind)
}
