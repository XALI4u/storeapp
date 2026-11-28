import { readFile, writeFile } from "node:fs/promises"
import { existsSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { pathToFileURL } from "node:url"
import path from "node:path"

const require = createRequire(import.meta.url)
const ts = require("typescript")

// Compile the real presentation modules for Node SSR, without replacing links
// or renderers with mocks. Output stays in the caller's temporary workspace.
export function themeRuntime(output) {
  const modules = new Map()
  const originalUrls = new Map()
  async function compile(file) {
    file = path.resolve(file)
    if (modules.has(file)) return modules.get(file)
    const target = path.join(output, `module-${modules.size}.mjs`)
    modules.set(file, target)
    originalUrls.set(pathToFileURL(target).href, pathToFileURL(file).href)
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
      if (specifier.startsWith("@workspace/"))
        dependency = createRequire(file).resolve(specifier)
      else if (
        specifier.startsWith("@hugeicons/") ||
        ["next/link", "next/navigation"].includes(specifier)
      ) {
        const url = pathToFileURL(createRequire(file).resolve(specifier)).href
        source = source.replace(match[0], `from ${JSON.stringify(url)}`)
      } else if (specifier.startsWith(".")) {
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
  return async (file) => {
    const entry = pathToFileURL(await compile(file)).href
    // Dependencies of compiled modules resolve from their owning packages.
    const hooks = registerHooks({
      resolve(specifier, context, nextResolve) {
        const originalUrl = originalUrls.get(context.parentURL)
        return nextResolve(
          specifier,
          originalUrl ? { ...context, parentURL: originalUrl } : context
        )
      },
    })
    try {
      return await import(entry)
    } finally {
      hooks.deregister()
    }
  }
}
