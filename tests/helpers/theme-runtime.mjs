import { readFile, writeFile } from "node:fs/promises"
import { existsSync } from "node:fs"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
import path from "node:path"

const require = createRequire(import.meta.url)
const ts = require("typescript")

// Compile the real presentation modules for Node SSR, without replacing links
// or renderers with mocks. Output stays in the caller's temporary workspace.
export function themeRuntime(output) {
  const modules = new Map()
  async function compile(file) {
    file = path.resolve(file)
    if (modules.has(file)) return modules.get(file)
    const target = path.join(output, `module-${modules.size}.mjs`)
    modules.set(file, target)
    let source = ts.transpileModule(await readFile(file, "utf8"), {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText
    for (const match of [...source.matchAll(/from\s+["']([^"']+)["']/g)]) {
      const specifier = match[1]
      let dependency
      if (specifier === "@workspace/theme-contract/navigation")
        dependency = path.resolve("packages/theme-contract/src/navigation.tsx")
      else if (specifier === "@workspace/theme-contract/cart")
        dependency = path.resolve("packages/theme-contract/src/cart.tsx")
      else if (specifier.startsWith(".")) {
        const base = path.resolve(path.dirname(file), specifier)
        dependency = [base, `${base}.ts`, `${base}.tsx`].find(existsSync)
        if (!dependency)
          throw new Error(`Unresolved presentation import: ${specifier}`)
      }
      if (dependency) {
        const url = pathToFileURL(await compile(dependency)).href
        source = source.replace(match[0], `from ${JSON.stringify(url)}`)
      }
    }
    await writeFile(target, source)
    return target
  }
  return async (file) => import(pathToFileURL(await compile(file)).href)
}
