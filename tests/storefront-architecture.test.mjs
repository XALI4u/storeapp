import assert from "node:assert/strict"
import test from "node:test"
import { readFile, readdir } from "node:fs/promises"
import { createRequire } from "node:module"
import path from "node:path"
const ts = createRequire(import.meta.url)("typescript")

async function modules(folder) {
  return (await readdir(folder, { recursive: true }))
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => path.join(folder, file))
}
async function imports(file) {
  const source = ts.createSourceFile(
    file,
    await readFile(file, "utf8"),
    ts.ScriptTarget.Latest,
    true
  )
  const values = []
  function visit(node) {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier
    )
      values.push(node.moduleSpecifier.text)
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) &&
          node.expression.text === "require"))
    ) {
      assert.ok(
        node.arguments[0] && ts.isStringLiteralLike(node.arguments[0]),
        `Computed dependency in ${file}`
      )
      values.push(node.arguments[0].text)
    }
    if (
      ts.isIdentifier(node) &&
      node.text === "process" &&
      file.replaceAll("\\", "/").startsWith("packages/seo/")
    )
      assert.fail(`SEO must receive configuration explicitly: ${file}`)
    ts.forEachChild(node, visit)
  }
  visit(source)
  return values
}

test("SEO policy stays independent of application, theme and framework implementations", async () => {
  for (const file of await modules("packages/seo/src"))
    for (const specifier of await imports(file)) {
      assert.ok(
        specifier.startsWith("."),
        `${file}: non-local SEO dependency ${specifier}`
      )
      const relative = path.relative(
        path.resolve("packages/seo/src"),
        path.resolve(path.dirname(file), specifier)
      )
      assert.ok(
        relative !== ".." &&
          !relative.startsWith(`..${path.sep}`) &&
          !path.isAbsolute(relative),
        `${file}: SEO dependency escaped its package`
      )
    }
  for (const file of await modules("apps/storefront/features/seo"))
    for (const specifier of await imports(file))
      assert.ok(
        !/theme-view|pages\/legacy|@workspace\/themes\/(server|styles)|@workspace\/custom-themes|^(react|react-dom|@workspace\/ui)(\/|$)/.test(
          specifier
        ),
        `${file}: SEO imported a renderer ${specifier}`
      )
})

test("the storefront loads implementations only through the registered core loader", async () => {
  for (const file of [
    ...(await modules("apps/storefront/features")),
    ...(await modules("apps/storefront/components")),
  ])
    for (const specifier of await imports(file))
      assert.ok(
        !/@workspace\/custom-themes|@workspace\/themes\/src/.test(specifier),
        `${file}: direct theme implementation ${specifier}`
      )
})
