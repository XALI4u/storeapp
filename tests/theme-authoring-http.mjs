import assert from "node:assert/strict"
import { spawn, execFile } from "node:child_process"
import { randomBytes, randomUUID } from "node:crypto"
import {
  appendFile,
  cp,
  mkdir,
  readdir,
  readFile,
  writeFile,
  realpath,
  symlink,
  lstat,
  link,
  copyFile,
  readlink,
  rm,
} from "node:fs/promises"
import { createRequire } from "node:module"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import path from "node:path"
import { once } from "node:events"
import { setTimeout } from "node:timers/promises"
import { pathToFileURL } from "node:url"
import { promisify } from "node:util"
import { createTheme, syncThemes } from "../scripts/themes.mjs"
import { defaultSettings } from "../packages/theme-contract/src/definition/index.ts"
import { initializeSite } from "../scripts/initialize-site.mjs"
import { verifyStorefrontPrerender } from "../scripts/check-storefront-prerender.mjs"

const root = path.resolve(process.cwd())
if (process.argv.includes("--run")) {
  const prepare = promisify(execFile)
  for (const session of process.argv.includes("--session-only")
    ? [true]
    : process.argv.includes("--authoring-only")
      ? [false]
      : [false, true]) {
    console.log(
      `Running isolated ${session ? "session" : "authoring"} acceptance.`
    )
    const { stdout } = await prepare(
      process.execPath,
      [
        "tests/theme-authoring-http.mjs",
        "--prepare",
        "--copy-dependencies",
        ...(session ? ["--session-isolation"] : []),
      ],
      { cwd: root }
    )
    const workspace = path.resolve(stdout.trim())
    assert.equal(
      path.dirname(workspace).toLowerCase(),
      path.resolve(tmpdir()).toLowerCase()
    )
    assert.match(
      path.basename(workspace),
      /^storeapp-(?:authoring|phase3)-[a-f0-9]{32}$/
    )
    try {
      const runner = spawn(
        process.execPath,
        [
          "--conditions=react-server",
          session
            ? "tests/theme-session-isolation.mjs"
            : "tests/theme-authoring-http.mjs",
          ...(session && !process.argv.includes("--storefront-only")
            ? ["--admin"]
            : []),
        ],
        { cwd: workspace, stdio: "inherit" }
      )
      assert.equal(
        (await once(runner, "exit"))[0],
        0,
        "Isolated theme acceptance failed"
      )
    } finally {
      // The suite owns this verified temporary copy; never follow workspace links.
      await rm(workspace, { recursive: true, force: true, maxRetries: 3 })
    }
  }
  process.exit(0)
}
if (process.argv.includes("--prepare")) {
  const destination = path.join(
    tmpdir(),
    `${process.argv.includes("--session-isolation") ? "storeapp-phase3" : "storeapp-authoring"}-${randomUUID().replaceAll("-", "")}`
  )
  try {
    await cp(root, destination, {
      recursive: true,
      filter(source) {
        const name = path.basename(source)
        return (
          ![
            "node_modules",
            ".git",
            ".next",
            ".turbo",
            ".local",
            ".themes.lock",
            "generated",
          ].includes(name) &&
          !name.startsWith(".theme-") &&
          !name.endsWith(".tsbuildinfo") &&
          !name.endsWith(".env") &&
          !(name.startsWith(".env") && !name.endsWith(".example"))
        )
      },
    })
    if (process.argv.includes("--copy-dependencies")) {
      // pnpm 11 otherwise tries reinstalling a copied dependency graph before run.
      // These dependencies are deliberately reused; never mutate their hard links.
      await appendFile(
        path.join(destination, "pnpm-workspace.yaml"),
        "\nverifyDepsBeforeRun: false\n"
      )
      // Reuse installed package files with hard links on the same volume (copy
      // across volumes). Recreate package junctions INSIDE the isolated root:
      // Turbopack intentionally refuses dependencies outside its filesystem root.
      async function copyModules(source, target) {
        const info = await lstat(source)
        if (info.isSymbolicLink()) {
          const resolved = await realpath(source).catch(async (error) => {
            if (error.code !== "ENOENT") throw error
            return path.resolve(path.dirname(source), await readlink(source))
          })
          const relative = path.relative(root, resolved)
          assert.ok(
            relative !== ".." &&
              !relative.startsWith(`..${path.sep}`) &&
              !path.isAbsolute(relative),
            "Installed dependencies must be inside the source workspace"
          )
          await symlink(path.join(destination, relative), target, "junction")
        } else if (info.isDirectory()) {
          await mkdir(target, { recursive: true })
          const entries = await readdir(source)
          for (let index = 0; index < entries.length; index += 16)
            await Promise.all(
              entries
                .slice(index, index + 16)
                .map((name) =>
                  copyModules(path.join(source, name), path.join(target, name))
                )
            )
        } else {
          await link(source, target).catch(async (error) => {
            if (error.code !== "EXDEV") throw error
            await copyFile(source, target)
          })
        }
      }
      const workspaces = [".", "themes"]
      for (const parent of ["apps", "packages"])
        for (const entry of await readdir(path.join(root, parent), {
          withFileTypes: true,
        }))
          if (entry.isDirectory())
            workspaces.push(path.join(parent, entry.name))
      for (const workspace of workspaces) {
        const source = path.join(root, workspace, "node_modules")
        if (
          await lstat(source).catch((error) => {
            if (error.code !== "ENOENT") throw error
          })
        )
          await copyModules(
            source,
            path.join(destination, workspace, "node_modules")
          )
      }
    }
  } catch (error) {
    await rm(destination, { recursive: true, force: true, maxRetries: 3 })
    throw error
  }
  console.log(destination)
  process.exit(0)
}

// This suite creates accounts and presentation data only in its own database.
assert.equal(
  path.dirname(root).toLowerCase(),
  path.resolve(tmpdir()).toLowerCase()
)
assert.match(path.basename(root), /^storeapp-authoring-[a-f0-9]{32}$/)
const require = createRequire(path.join(root, "packages/database/package.json"))
const { MongoClient } = require("mongodb")
const uri = process.env.MONGODB_THEME_TEST_URI ?? "mongodb://localhost:27017/"
assert.match(uri, /^mongodb:\/\/(?:localhost|127\.0\.0\.1):\d+\/$/)
const database = `storeapp_authoring_${randomUUID().replaceAll("-", "")}`
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 })
const db = client.db(database)
const children = []
let categoryClient
async function freePort() {
  const reservation = createServer().listen(0, "127.0.0.1")
  await once(reservation, "listening")
  const { port } = reservation.address()
  await new Promise((resolve) => reservation.close(resolve))
  return port
}
const port = await freePort(),
  adminPort = await freePort()
const origin = `http://127.0.0.1:${port}`
const adminOrigin = `http://localhost:${adminPort}`
const secret = randomBytes(32).toString("hex")
const env = {
  ...process.env,
  NODE_ENV: "production",
  VERCEL: "1",
  VERCEL_ENV: "production",
  MONGODB_URI: uri,
  MONGODB_DATABASE: database,
  STOREFRONT_URL: `https://127.0.0.1:${port}`,
  ADMIN_URL: `https://localhost:${adminPort}`,
  STOREFRONT_INDEXING: "enabled",
  THEME_REVALIDATION_SECRET: secret,
  THEME_REVALIDATION_TIMEOUT_MS: "10000",
  AUTH_SECRET: randomBytes(32).toString("hex"),
  AUTH_SESSION_EXPIRES_IN_SECONDS: "86400",
  AUTH_SESSION_UPDATE_AGE_SECONDS: "3600",
  AUTH_PASSWORD_MIN_LENGTH: "12",
  AUTH_PASSWORD_MAX_LENGTH: "128",
  AUTH_RATE_LIMIT_WINDOW_SECONDS: "60",
  AUTH_RATE_LIMIT_MAX_REQUESTS: "60",
  AUTH_SIGN_IN_WINDOW_SECONDS: "60",
  AUTH_SIGN_IN_MAX_REQUESTS: "5",
  AUTH_TRUSTED_IP_HEADER: "x-test-client-ip",
}
const runtimeErrors = new Set()
function child(args, cwd, inspectRuntime = false) {
  const subprocess = spawn(process.execPath, args, {
    cwd,
    env,
    stdio: inspectRuntime ? ["ignore", "inherit", "pipe"] : "inherit",
    windowsHide: true,
  })
  if (inspectRuntime) {
    let tail = ""
    subprocess.stderr.on("data", (chunk) => {
      process.stderr.write(chunk)
      const text = tail + chunk.toString()
      for (const code of [
        "blocking-prerender-metadata-runtime",
        "NEXT_STATIC_GEN_BAILOUT",
      ])
        if (text.includes(code)) runtimeErrors.add(code)
      tail = text.slice(-256)
    })
  }
  children.push(subprocess)
  return subprocess
}
async function run(args, cwd) {
  assert.equal((await once(child(args, cwd), "exit"))[0], 0, args.join(" "))
}
const request = (base, route, options = {}) =>
  fetch(new URL(route, base), {
    redirect: "manual",
    ...options,
    headers: { "x-test-client-ip": "127.0.0.1", ...options.headers },
    signal: AbortSignal.timeout(30000),
  }).catch((error) => {
    throw new Error(`HTTP failed: ${base}${route}`, { cause: error })
  })
async function start(app, port, base) {
  const next = createRequire(path.join(app, "package.json")).resolve(
    "next/dist/bin/next"
  )
  const server = child(
    [
      next,
      "start",
      "--hostname",
      new URL(base).hostname,
      "--port",
      String(port),
    ],
    app,
    true
  )
  for (let attempt = 0; ; attempt++) {
    try {
      await request(base, "/favicon.ico")
      return
    } catch (error) {
      if (attempt === 60 || server.exitCode !== null) throw error
      await setTimeout(250)
    }
  }
}
async function builtCss(app) {
  const folder = path.join(app, ".next/static")
  const files = (await readdir(folder, { recursive: true })).filter((file) =>
    file.endsWith(".css")
  )
  return (
    await Promise.all(
      files.map((file) => readFile(path.join(folder, file), "utf8"))
    )
  ).join("\n")
}

try {
  await client.connect()
  const info = await db.admin().command({ hello: 1 })
  assert.ok(info.setName, "Authoring acceptance uses a local replica set")
  const initialSettings = {}
  for (const id of ["author-one", "author-two"]) {
    await createTheme(id, root, { categories: ["digital", "services"] })
    const folder = path.join(root, "themes", id)
    const { definition: original } = await import(
      pathToFileURL(path.join(folder, "manifest.ts")).href
    )
    const definition = structuredClone(original)
    initialSettings[id] = defaultSettings(definition)
    // Exercise a real query-dependent home, as used by published category lists.
    definition.pages.home.bindings.categories = {
      source: "category-list",
      params: { parent: "root", pageId: "category-view", cursorQuery: "after" },
    }
    definition.messages.en.strings.story = "Our story"
    definition.messages.ar.strings.story = "قصتنا"
    definition.layouts.story = {
      ...definition.layouts.editorial,
      slots: {},

    }
    definition.pages.story = {
      layoutId: "story",
      bindings: {
        profile: { source: "store-profile", params: {} },
        categories: {
          source: "category-list",
          params: { parent: "root", pageId: "category-view" },
        },
      },
      slots: {},
      metadata: {
        title: { kind: "message", key: "story" },
        description: { kind: "message", key: "welcome" },
      },
    }
    definition.pages.detail = definition.pages.story
    definition.pages["category-view"] = {
      layoutId: "story",
      bindings: {
        category: { source: "category", params: {} },
        children: {
          source: "category-list",
          params: {
            parent: "current",
            pageId: "category-view",
            cursorQuery: "after",
          },
        },
      },
      slots: {},
      metadata: {
        title: { kind: "data", binding: "category", field: "name" },
        description: { kind: "message", key: "welcome" },
      },
    }
    await writeFile(
      path.join(folder, "manifest.ts"),
      `import { defineTheme } from "@workspace/theme-contract/definition"\nexport const definition = defineTheme(${JSON.stringify(definition, null, 2)} as const)\n`
    )
    await mkdir(path.join(folder, "pages/company"), { recursive: true })
    await writeFile(
      path.join(folder, "pages/company/story.tsx"),
      `import type { PageProps } from "@workspace/theme-contract/definition"
import { PageLink } from "../../page-link"
import type { definition } from "../../manifest"
export function Story({ messages, data, locale, params }: PageProps<typeof definition, "story">) {
  return <article className="grid gap-[37px]">
    <h1 className="border-s-4 border-[var(--theme-accent)] ps-4">{messages.story}</h1>
    <p>{data.profile.name}</p><p data-slug>{params.slug}</p><PageLink pageId="home" locale={locale}>{messages.home}</PageLink><ul>{data.categories.items.map(item => <li key={item.id}>{item.target ? <PageLink {...item.target}>{item.name}</PageLink> : item.name}</li>)}</ul>
  </article>
}\n`
    )
    await mkdir(path.join(folder, "layouts"), { recursive: true })
    await writeFile(
      path.join(folder, "layouts/story.tsx"),
      `import type { LayoutProps } from "@workspace/theme-contract/definition"
import type { definition } from "../manifest"
export function StoryLayout({ content, pending, messages }: LayoutProps<typeof definition, "story">) {
  return <section data-story-layout="${id}"><a href="#store-content">{messages.skip}</a><main id="store-content" aria-busy={pending || undefined} className="mx-auto w-full max-w-3xl p-8">{content}</main></section>
}\n`
    )
    await writeFile(
      path.join(folder, "pages/category.tsx"),
      `import type { PageProps } from "@workspace/theme-contract/definition"
import { PageLink } from "../page-link"
import { Language } from "../preferences"
import type { definition } from "../manifest"
export function Category({ data }: PageProps<typeof definition, "category-view">) {
  return <article><Language /><h1 data-category>{data.category.name}</h1><p data-description>{data.category.description}</p><ul>{data.children.items.map(item => <li key={item.id}>{item.target ? <PageLink {...item.target}>{item.name}</PageLink> : item.name}</li>)}</ul>{data.children.next && <span data-next>{data.children.next}</span>}</article>
}\n`
    )
    await writeFile(
      path.join(folder, "pages/company/art.css"),
      `[data-store-theme="${id}"] [data-story-layout] { --authoring-resource: 1; }\n`
    )
    await writeFile(
      path.join(folder, "styles.css"),
      '@import "./pages/company/art.css";\n'
    )
    const implementation = await readFile(
      path.join(folder, "theme.tsx"),
      "utf8"
    )
    await writeFile(
      path.join(folder, "theme.tsx"),
      'import { Category } from "./pages/category"\nimport { Story } from "./pages/company/story"\nimport { StoryLayout } from "./layouts/story"\n' +
        implementation
          .replace(
            "home: Home,",
            '"category-view": Category, detail: Story, story: Story, home: Home,'
          )
          .replace(
            "editorial: StoreLayout",
            "story: StoryLayout, editorial: StoreLayout"
          )
    )
  }
  // Explicit site initialization, then an author edit; initialization never replaces it.
  // This root is the suite-owned temporary copy, never the author's workspace.
  await rm(path.join(root, "themes/site.ts"), { force: true })
  const sitePath = await initializeSite(root)
  const { site } = await import(pathToFileURL(sitePath).href)
  const { category: _category, ...baseRoutes } = site.routes
  const authored = {
    ...site,
    routes: {
      ...baseRoutes,
      "category-view": {
        path: "/discover/:handle",
        localizedPaths: { ar: "/اكتشف/:handle" },
        indexing: "index",
        resource: { source: "category", param: "handle" },
      },
      detail: {
        path: "/company/story/:slug",
        localizedPaths: { ar: "/الشركة/قصتنا/:slug" },
        indexing: "index",
      },
      story: {
        path: "/company/story",
        localizedPaths: { ar: "/الشركة/قصتنا" },
        indexing: "index",
      },
    },
  }
  await writeFile(
    sitePath,
    `import { defineSite } from "@workspace/theme-contract/routing"\nexport const site = defineSite(${JSON.stringify(authored, null, 2)} as const)\n`
  )
  await assert.rejects(initializeSite(root), { code: "EEXIST" })
  await syncThemes(root)
  // Imports above are cached by Node; verify final authored sources in fresh processes.
  const typescript = createRequire(path.join(root, "package.json")).resolve(
    "typescript/bin/tsc"
  )
  await run([typescript, "--noEmit"], path.join(root, "themes"))
  await run(
    ["--conditions=react-server", "scripts/check-theme-compatibility.mjs"],
    root
  )
  for (const id of ["author-one", "author-two"])
    await run(
      [
        "--conditions=react-server",
        "scripts/check-theme-compatibility.mjs",
        id,
      ],
      root
    )
  await db.collection("storeInstallation").insertOne({
    key: "store",
    status: "complete",
    storeName: "Authoring acceptance store",
    defaultLocale: "ar",
  })
  await db.collection("storePresentation").insertOne({
    _id: "store",
    activeTheme: "author-one",
    revision: 0,
    revalidationPending: false,
    settings: {
      "author-one": {
        ...initialSettings["author-one"],
        accent: "#123abc",
        "show-menu": true,
      },
      "author-two": {
        ...initialSettings["author-two"],
        accent: "#654321",
        "show-menu": false,
      },
    },
  })
  const storefront = path.join(root, "apps/storefront"),
    admin = path.join(root, "apps/admin")
  const turbo = createRequire(path.join(root, "package.json")).resolve(
    "turbo/bin/turbo"
  )
  for (const app of ["storefront", "admin"])
    await run(
      [turbo, "run", "build", `--filter=${app}`, "--cache=local:w"],
      root
    )
  const css = await builtCss(storefront)
  assert.equal(
    await verifyStorefrontPrerender(path.join(storefront, ".next")),
    2
  )
  assert.match(css, /gap:\s*37px/)
  assert.match(css, /--authoring-resource/)
  assert.doesNotMatch(await builtCss(admin), /--authoring-resource/)
  const prerender = JSON.parse(
    await readFile(
      path.join(storefront, ".next/prerender-manifest.json"),
      "utf8"
    )
  )
  for (const route of ["/en", "/ar", "/en/company/story", "/ar/الشركة/قصتنا"])
    assert.ok(prerender.routes[route], `Prerender ${route}`)
  await start(storefront, port, origin)
  await start(admin, adminPort, adminOrigin)
  const readPage = async (route) => {
    const response = await request(origin, route)
    assert.equal(response.status, 200, route)
    const html = await response.text()
    assert.doesNotMatch(html, /"digest":"\d+"/)
    return html
  }
  for (const [id, accent] of [
    ["author-one", "#123abc"],
    ["author-two", "#654321"],
  ]) {
    if (id === "author-two") {
      // The fixture changes only its isolated selection; application revalidation is real.
      await db
        .collection("storePresentation")
        .updateOne(
          { _id: "store" },
          { $set: { activeTheme: id }, $inc: { revision: 1 } }
        )
      const response = await request(origin, "/api/themes/revalidate", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}` },
      })
      assert.equal(response.status, 204)
    }
    for (const [locale, route, title] of [
      ["en", "/company/story", "Our story"],
      ["ar", "/الشركة/قصتنا", "قصتنا"],
    ]) {
      const html = await readPage(`/${locale}${route}`)
      assert.ok(html.includes(`data-store-theme="${id}"`))
      assert.ok(html.includes(`data-story-layout="${id}"`))
      assert.ok(
        html.includes(title) && html.includes("Authoring acceptance store")
      )
      assert.ok(html.includes(`--theme-accent:${accent}`))
      assert.ok(
        html.includes(`href="/${locale}"`) ||
          html.includes(`href="/${locale}/"`)
      )
      assert.ok(html.includes(`<title>${title}</title>`))
      for (const slug of ["chapter", "book%2F", "book%", "كتاب"]) {
        const parameterPage = await readPage(
          `/${locale}${route}/${encodeURIComponent(slug)}`
        )
        assert.ok(
          parameterPage.includes(`>${slug}</p>`),
          "Parameter renders after exactly one decode"
        )
        assert.ok(
          parameterPage.includes(`${encodeURIComponent(slug)}"`),
          "Canonical encodes the original parameter"
        )
      }
      const home = await readPage(`/${locale}`)
      assert.ok(home.includes(`data-store-theme="${id}"`))
    }
  }
  const password = randomBytes(24).toString("hex"),
    email = "authoring@example.test"
  const signup = await request(origin, "/api/auth/sign-up/email", {
    method: "POST",
    headers: { origin: env.STOREFRONT_URL, "content-type": "application/json" },
    body: JSON.stringify({ name: "Authoring tester", email, password }),
  })
  assert.equal(signup.status, 200)
  const registeredUserId = (await signup.json()).user.id
  const { changeAdminAccess } =
    await import("../packages/auth/scripts/admin-access.mjs")
  await changeAdminAccess(db, "grant", email)
  const login = await request(adminOrigin, "/api/auth/sign-in/email", {
    method: "POST",
    headers: { origin: env.ADMIN_URL, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  })
  assert.equal(login.status, 200)
  const cookie = login.headers
    .getSetCookie()
    .map((value) => value.split(";", 1)[0])
    .join("; ")
  assert.match(cookie, /\.session_token=/)
  const screen = await request(adminOrigin, "/themes", {
    headers: { cookie: `${cookie}; admin-locale=en` },
  })
  assert.equal(screen.status, 200)
  const html = await screen.text()
  assert.ok(html.includes("Browse by type") && html.includes("Digital"))
  assert.ok(html.includes("author-one") && html.includes("author-two"))
  assert.ok(
    html.includes('name="setting:accent"'),
    "Authorized settings forms rendered"
  )
  assert.ok(html.includes('aria-pressed="false"'), "Discovery buttons rendered")
  const categoryHeaders = { cookie: `${cookie}; admin-locale=en` }
  const deniedCategories = await request(adminOrigin, "/categories/new", {
    headers: categoryHeaders,
  })
  assert.ok(
    !(await deniedCategories.text()).includes('id="category-name"'),
    "Admin access alone cannot expose a category editor"
  )
  const catalog = createRequire(path.join(root, "apps/admin/package.json"))
  const { initializeCategories } = await import(
    pathToFileURL(catalog.resolve("@workspace/commerce/catalog/categories/initialize"))
      .href
  )
  const { createCategoryService } = await import(
    pathToFileURL(catalog.resolve("@workspace/commerce/catalog/categories/server")).href
  )
  const { getDatabase: categoryDatabase } = await import(
    pathToFileURL(catalog.resolve("@workspace/database/server")).href
  )
  categoryClient = categoryDatabase({ uri, name: database }).client
  await initializeCategories(db, ["ar", "en"])
  await db.collection("accessGrants").updateOne(
    { userId: registeredUserId },
    {
      $addToSet: {
        capabilities: {
          $each: [
            "categories:read",
            "categories:write",
            "categories:publish",
            "categories:delete",
          ],
        },
      },
    }
  )
  const service = createCategoryService({
    database: { uri, name: database },
    locales: ["ar", "en"],
    authorize: async () => registeredUserId,
  })
  const translation = (name, slug) => ({
    name,
    slug,
    description: "",
    seoTitle: "",
    seoDescription: "",
    imageAlt: "",
  })
  const category = await service.save(null, null, {
    parentId: null,
    position: 0,
    imageId: null,
    status: "draft",
    translations: {
      en: translation("Acceptance category", "acceptance"),
      ar: translation("تصنيف القبول", "تصنيف-القبول"),
    },
  })
  for (const [locale, name] of [
    ["en", "Acceptance category"],
    ["ar", "تصنيف القبول"],
  ]) {
    const headers = { cookie: `${cookie}; admin-locale=${locale}` }
    const list = await (
      await request(adminOrigin, "/categories", { headers })
    ).text()
    assert.ok(
      list.includes(name) && list.includes(`/categories/${category.id}`),
      "Authorized category list renders translated real data"
    )
    const editor = await (
      await request(adminOrigin, `/categories/${category.id}`, { headers })
    ).text()
    assert.ok(
      editor.includes('id="category-name"') &&
        editor.includes('id="category-status"'),
      "The real category editor renders without an RSC error"
    )
    const emptyEditor = await (
      await request(adminOrigin, "/categories/new", { headers })
    ).text()
    assert.ok(
      emptyEditor.includes('id="category-name"'),
      "The create route renders the interactive editor"
    )
  }
  const toInput = ({ parentId, position, status, imageId, translations }) => ({
    parentId,
    position,
    status,
    imageId,
    translations,
  })
  const missingCategory = await request(origin, "/en/discover/acceptance")
  const missingHtml = await missingCategory.text()
  assert.ok(
    !/data-category(?:=|>)/.test(missingHtml) &&
      missingHtml.includes("noindex"),
    "Drafts are not public and the negative lookup can be cached"
  )
  const published = await service.save(category.id, category.revision, {
    ...toInput(category),
    status: "published",
    translations: {
      en: {
        ...category.translations.en,
        description: "Category details",
        seoTitle: "Category search title",
        seoDescription: "Category search description",
      },
      ar: category.translations.ar,
    },
  })
  const child = await service.save(null, null, {
    parentId: published.id,
    position: 0,
    imageId: null,
    status: "published",
    translations: {
      en: translation("Visible child", "visible-child"),
      ar: translation("تصنيف فرعي", "تصنيف-فرعي"),
    },
  })
  const singleLocale = await service.save(null, null, {
    parentId: null,
    position: 1,
    imageId: null,
    status: "published",
    translations: { ar: translation("عربي فقط", "عربي-فقط") },
  })
  assert.equal(
    (await request(origin, "/api/categories/revalidate", { method: "POST" }))
      .status,
    401
  )
  const { completeCategoryRevalidation } = await import(
    pathToFileURL(catalog.resolve("@workspace/commerce/catalog/categories/server")).href
  )
  const refreshCategories = () =>
    completeCategoryRevalidation(db, async () => {
      const response = await request(origin, "/api/categories/revalidate", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}` },
      })
      assert.equal(response.status, 204)
    })
  assert.equal(await refreshCategories(), true)
  const english = await readPage("/en/discover/acceptance?tag=one&tag=two")
  assert.ok(
    (await readPage("/en/company/story")).includes("Acceptance category"),
    "Category invalidation updates a previously prerendered public list"
  )
  assert.ok(
    english.includes("data-category") &&
      english.includes("Acceptance category") &&
      english.includes("Visible child")
  )
  assert.ok(
    english.includes("<title>Category search title</title>") &&
      english.includes('content="Category search description"')
  )
  assert.ok(
    english.includes(`href="${env.STOREFRONT_URL}/en/discover/acceptance"`)
  )
  assert.ok(
    english.includes(encodeURIComponent("تصنيف-القبول")),
    "The language control and metadata receive the translated resource slug"
  )
  const arabic = await readPage(
    `/ar/${encodeURIComponent("اكتشف")}/${encodeURIComponent("تصنيف-القبول")}`
  )
  assert.ok(arabic.includes("تصنيف القبول") && arabic.includes("تصنيف فرعي"))
  const single = await readPage(
    `/ar/${encodeURIComponent("اكتشف")}/${encodeURIComponent("عربي-فقط")}`
  )
  assert.ok(
    !/<link[^>]+hrefLang="en"/i.test(single),
    "Missing translations do not acquire guessed hreflang links"
  )
  const sitemapPath = "/sitemaps/categories/sitemap/0.xml"
  const robots = await (await request(origin, "/robots.txt")).text()
  assert.ok(
    robots.includes(sitemapPath),
    "Robots discovers the partitioned category sitemap"
  )
  const sitemap = await (await request(origin, sitemapPath)).text()
  assert.ok(
    sitemap.includes("/en/discover/acceptance") &&
      sitemap.includes("visible-child")
  )
  assert.ok(
    !sitemap.includes(
      `/en/discover/${encodeURIComponent(singleLocale.translations.ar.slug)}`
    )
  )
  const changed = await service.save(published.id, published.revision, {
    ...toInput(published),
    translations: {
      ...published.translations,
      en: {
        ...published.translations.en,
        name: "Changed category",
        seoTitle: "Changed search title",
      },
    },
  })
  assert.equal(await refreshCategories(), true)
  assert.ok(
    (await readPage("/en/discover/acceptance")).includes(
      "<title>Changed search title</title>"
    ),
    "Invalidation updates both body and metadata"
  )
  await service.save(changed.id, changed.revision, {
    ...toInput(changed),
    status: "archived",
  })
  assert.equal(await refreshCategories(), true)
  const hidden = await (
    await request(origin, "/en/discover/visible-child")
  ).text()
  assert.ok(
    !/data-category(?:=|>)/.test(hidden) && hidden.includes("noindex"),
    "Hiding a parent hides its descendant route"
  )
  const hiddenSitemap = await (await request(origin, sitemapPath)).text()
  assert.ok(
    !(await readPage("/en/company/story")).includes("Acceptance category"),
    "The prerendered list removes an archived category without a rebuild"
  )
  assert.ok(
    !hiddenSitemap.includes("/en/discover/acceptance") &&
      !hiddenSitemap.includes("visible-child"),
    "Invalidation removes hidden branches from sitemap"
  )
  assert.ok(child.id)
  assert.deepEqual(
    [...runtimeErrors],
    [],
    "Successful HTTP responses must not hide metadata prerender failures"
  )
  console.log(
    "Authoring acceptance passed: themes, authored routes, category data, translated slugs, metadata, sitemap, cache invalidation, hidden branches and admin editors in both languages."
  )
} finally {
  for (const process of children.reverse())
    if (process.exitCode === null && process.signalCode === null) {
      const exited = once(process, "exit")
      process.kill()
      await exited
    }
  try {
    await categoryClient?.close()
    await db.dropDatabase()
  } finally {
    await client.close()
  }
}
