import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { randomBytes, randomUUID } from "node:crypto"
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import path from "node:path"
import { once } from "node:events"
import { setTimeout } from "node:timers/promises"
import { definitionFixture } from "./fixtures/theme-v3.mjs"

// Run only in an isolated copy. The test owns its database and child server.
const root = path.resolve(process.cwd())
assert.equal(
  path.dirname(root).toLowerCase(),
  path.resolve(tmpdir()).toLowerCase()
)
assert.match(path.basename(root), /^storeapp-phase3-[a-f0-9]{32}$/)
const app = path.join(root, "apps/storefront")
const require = createRequire(path.join(root, "packages/database/package.json"))
const { MongoClient } = require("mongodb")
const next = createRequire(path.join(app, "package.json")).resolve(
  "next/dist/bin/next"
)
const turbo = createRequire(path.join(root, "package.json")).resolve(
  "turbo/bin/turbo"
)
const database = `storeapp_phase3_${randomUUID().replaceAll("-", "")}`
const uri = process.env.MONGODB_THEME_TEST_URI ?? "mongodb://localhost:27017/"
assert.match(uri, /^mongodb:\/\/(?:localhost|127\.0\.0\.1):\d+\/$/)
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 })
const db = client.db(database)
async function freePort() {
  const reservation = createServer().listen(0, "127.0.0.1")
  await once(reservation, "listening")
  const { port } = reservation.address()
  await new Promise((resolve) => reservation.close(resolve))
  return port
}
const port = await freePort()
const origin = `http://127.0.0.1:${port}`
const publicOrigin = `https://127.0.0.1:${port}`
const secret = randomBytes(32).toString("hex")
const env = {
  ...process.env,
  NODE_ENV: "production",
  MONGODB_URI: uri,
  MONGODB_DATABASE: database,
  STOREFRONT_URL: publicOrigin,
  STOREFRONT_INDEXING: "enabled",
  THEME_REVALIDATION_SECRET: secret,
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

async function fixtureTheme(id, tag) {
  const definition = definitionFixture(id)
  definition.settings.fields.font.options.push("display")
  definition.assets.fonts.display = definition.assets.fonts.body
  definition.assets.images.alternate = {
    src: "/alternate.svg",
    width: 400,
    height: 300,
  }
  definition.pages.home.metadata.title = { kind: "message", key: "title" }
  definition.messages.en.strings.title = `${id} English`
  definition.messages.ar.strings.title = `${id} العربية`
  definition.layouts.default.slots["customer-menu"].renderer = "menu"
  definition.pages.account.slots.form.renderer = "account"
  const folder = path.join(root, "themes", id)
  await mkdir(folder, { recursive: true })
  await writeFile(
    path.join(folder, "manifest.ts"),
    `export const definition = ${JSON.stringify(definition)} as const\n`
  )
  await writeFile(
    path.join(folder, "styles.css"),
    `[data-store-theme="${id}"] { --isolation-theme-css: ${id}; }\n`
  )
  await writeFile(
    path.join(folder, "theme.tsx"),
    `
    import { defineImplementation, type PageProps, type LayoutProps } from "@workspace/theme-contract/definition"
    import { definition } from "./manifest"
    function Page({ messages, params, images }: PageProps<typeof definition, "home">) {
      return <><h1>{messages.title}{params.slug && " " + params.slug}</h1>{images.hero && <img {...images.hero} />}</>
    }
    function Layout({ content, slots, messages }: LayoutProps<typeof definition, "default">) {
      return <${tag} data-test-layout="${id}"><a href="#store-content">{messages.skip}</a>{slots["customer-menu"]}<main id="store-content">{content}</main></${tag}>
    }
    export const theme = defineImplementation({ definition, pages: {
      home: Page, about: Page,
      login: ({slots}) => <><h1>Login</h1>{slots.form}</>,
      register: ({slots}) => <><h1>Register</h1>{slots.form}</>,
      account: ({slots}) => <><h1>Account</h1>{slots.form}</>,
    }, layouts: { default: Layout }, fonts: {
      body: { ar: { className: "fixture-font-body" }, en: { className: "fixture-font-body" } },
      display: { ar: { className: "fixture-font-display" }, en: { className: "fixture-font-display" } },
    }, fragments: {
      "customer-login": { source: "customer-login", render: () => null },
      "customer-register": { source: "customer-register", render: () => null },
      menu: { source: "customer-menu", render: ({data}) => <p data-test-menu>{data.status === "authenticated" ? data.name : "Guest"}</p> },
      account: { source: "customer-account", render: ({data}) => <p data-test-account>{data.email}</p> },
    } })
  `
  )
}

let server, adminServer
async function builtCssIncludes(appDirectory, text) {
  const folder = path.join(appDirectory, ".next/static")
  for (const file of await readdir(folder, { recursive: true })) {
    if (
      file.endsWith(".css") &&
      (await readFile(path.join(folder, file), "utf8")).includes(text)
    )
      return true
  }
  return false
}
try {
  await client.connect()
  const publicDirectory = path.join(app, "public")
  await mkdir(publicDirectory, { recursive: true })
  await writeFile(
    path.join(publicDirectory, "alternate.svg"),
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"/>'
  )
  await fixtureTheme("isolation-one", "section")
  await fixtureTheme("isolation-two", "article")
  const routes = {
    home: { path: "/", indexing: "index" },
    login: { path: "/login", indexing: "noindex" },
    register: { path: "/register", indexing: "noindex" },
    account: { path: "/account", indexing: "noindex" },
    about: {
      path: "/story/:slug",
      localizedPaths: { ar: "/قصة/:slug" },
      indexing: "index",
    },
  }
  const siteFile = path.join(root, "themes/site.ts")
  const siteSource = `export const site = ${JSON.stringify({ routes, redirects: [] })} as const\n`
  try {
    await writeFile(siteFile, siteSource, { flag: "wx" })
  } catch (error) {
    if (
      error.code !== "EEXIST" ||
      (await readFile(siteFile, "utf8")) !== siteSource
    )
      throw error
  }
  await db.collection("storeInstallation").insertOne({
    key: "store",
    status: "complete",
    storeName: "Isolated storefront",
  })
  const presentations = db.collection("storePresentation")
  await presentations.insertOne({
    _id: "store",
    activeTheme: "isolation-one",
    settings: {
      "isolation-one": {
        accent: "#123456",
        font: "body",
        hero: null,
        "show-menu": true,
      },
      "isolation-two": {
        accent: "#222222",
        font: "body",
        hero: null,
        "show-menu": true,
      },
    },
    revision: 0,
    revalidationPending: false,
  })
  const build = spawn(
    process.execPath,
    [
      turbo,
      "run",
      "build",
      "--filter=storefront",
      "--force",
      "--concurrency=1",
    ],
    {
      cwd: root,
      env,
      stdio: "inherit",
    }
  )
  assert.equal((await once(build, "exit"))[0], 0, "Production build failed")
  assert.ok(
    await builtCssIncludes(app, "--isolation-theme-css"),
    "Storefront includes the scoped theme CSS"
  )
  const { mutateTheme, completeRevalidation } =
    await import("../apps/admin/features/themes/mutations.ts")
  const manifest = JSON.parse(
    await readFile(path.join(app, ".next/prerender-manifest.json"), "utf8")
  )
  for (const locale of ["ar", "en"])
    assert.ok(manifest.routes[`/${locale}`], `Prerender ${locale}`)
  server = spawn(
    process.execPath,
    [next, "start", "--hostname", "127.0.0.1", "--port", String(port)],
    { cwd: app, env, stdio: "inherit" }
  )
  const request = (url, options = {}) =>
    fetch(new URL(url, origin), {
      redirect: "manual",
      ...options,
      headers: { "x-test-client-ip": "127.0.0.1", ...options.headers },
      signal: AbortSignal.timeout(20000),
    })
  for (let attempt = 0; ; attempt++) {
    try {
      await request("/favicon.ico")
      break
    } catch (error) {
      if (attempt === 40 || server.exitCode !== null) throw error
      await setTimeout(250)
    }
  }
  async function register(label) {
    const name = `Customer ${label}`
    const email = `${label.toLowerCase()}@example.test`
    const password = randomBytes(24).toString("hex")
    const response = await request("/api/auth/sign-up/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: publicOrigin,
        "x-test-client-ip": "127.0.0.1",
      },
      body: JSON.stringify({
        name,
        email,
        password,
      }),
    })
    assert.equal(response.status, 200, `Registration ${label}`)
    const cookie = response.headers
      .getSetCookie()
      .map((value) => value.split(";", 1)[0])
      .join("; ")
    assert.match(cookie, /\.session_token=/, "Session cookie issued")
    return { name, email, cookie, password }
  }
  const a = await register("Alpha")
  const b = await register("Beta")
  const page = async (url, user) => {
    const response = await request(url, {
      headers: user ? { cookie: user.cookie } : {},
    })
    assert.equal(response.status, 200, url)
    if (user)
      assert.match(
        response.headers.get("cache-control") ?? "",
        /private|no-store/
      )
    return response.text()
  }
  function own(html, user, other, field) {
    assert.ok(html.includes(user[field]), `Own ${field} rendered`)
    assert.ok(
      !html.includes(other[field]),
      `Other customer's ${field} excluded`
    )
    for (const pair of user.cookie.split("; ")) {
      if (!/\.session_(?:token|data)=/.test(pair)) continue
      const value = pair.slice(pair.indexOf("=") + 1)
      if (value)
        assert.ok(!html.includes(value), "Cookie excluded from HTML and Flight")
    }
  }
  async function activate(id) {
    const previous = (await page("/en", a)).match(
      /data-store-theme="([^"]+)"/
    )?.[1]
    assert.ok(previous && previous !== id)
    assert.equal(
      await mutateTheme(db, "activate", await form(id), async () => {
        const denied = await request("/api/themes/revalidate", {
          method: "POST",
        })
        assert.equal(denied.status, 401)
        assert.ok(
          (await page("/en", a)).includes(`data-store-theme="${previous}"`),
          "Unauthorized request cannot expire the warm cache"
        )
        await invalidate()
      }),
      "saved"
    )
  }
  const read = () => presentations.findOne({ _id: "store" })
  async function form(id, fields = {}) {
    const values = new FormData()
    values.set("theme", id)
    values.set("revision", String((await read()).revision))
    for (const [key, value] of Object.entries(fields))
      values.set(`setting:${key}`, value)
    return values
  }
  async function invalidate() {
    const response = await request("/api/themes/revalidate", {
      method: "POST",
      headers: { authorization: `Bearer ${secret}` },
    })
    assert.equal(response.status, 204)
  }
  const desired = {
    accent: "#654321",
    font: "display",
    hero: "alternate",
    "show-menu": "false",
  }
  let unexpectedInvalidations = 0
  const inactiveInvalidation = async () => {
    unexpectedInvalidations++
  }
  assert.equal(
    await mutateTheme(
      db,
      "save",
      await form("isolation-two", { ...desired, font: "unknown" }),
      inactiveInvalidation
    ),
    "invalid"
  )
  assert.equal(
    await mutateTheme(
      db,
      "activate",
      await form("canvas"),
      inactiveInvalidation
    ),
    "incompatible"
  )
  const drafts = await Promise.all([
    form("isolation-two", desired),
    form("isolation-two", desired),
  ])
  assert.deepEqual(
    (
      await Promise.all(
        drafts.map((draft) =>
          mutateTheme(db, "save", draft, inactiveInvalidation)
        )
      )
    ).sort(),
    ["conflict", "saved"]
  )
  assert.equal(unexpectedInvalidations, 0)
  assert.equal((await read()).activeTheme, "isolation-one")
  const staleDraft = await form("isolation-two", {
    ...desired,
    accent: "#ff0000",
  })
  for (const [user, other] of [
    [a, b],
    [b, a],
    [a, b],
  ]) {
    own(await page("/en", user), user, other, "name")
    own(await page("/ar/account", user), user, other, "email")
  }
  const guest = await page("/en")
  assert.ok(!guest.includes(a.name) && !guest.includes(b.name))
  const protectedGuest = await page("/en/account")
  assert.ok(
    protectedGuest.includes("NEXT_REDIRECT"),
    "Guest account access redirects"
  )
  assert.ok(
    !protectedGuest.includes(a.email) && !protectedGuest.includes(b.email)
  )
  const dynamic = "/en/story/first"
  assert.ok(
    (await page(dynamic, a))
      .replaceAll("<!-- -->", "")
      .includes("isolation-one English first"),
    "First dynamic page uses the active theme"
  )
  assert.match(await page("/en/unpublished"), /noindex/)
  await activate("isolation-two")
  assert.equal(
    await mutateTheme(db, "save", staleDraft, invalidate),
    "conflict"
  )
  for (const [locale, title] of [
    ["en", "English"],
    ["ar", "العربية"],
  ]) {
    const html = await page(`/${locale}`, a)
    assert.ok(
      html.includes('<article data-test-layout="isolation-two"'),
      `Updated ${locale} layout. Observed theme: ${html.match(/data-store-theme="([^"]+)"/)?.[1] ?? "absent"}`
    )
    assert.ok(html.includes(`<title>isolation-two ${title}</title>`))
    assert.ok(
      !html.includes(a.name) &&
        !html.includes(b.name) &&
        !html.includes("isolation-one")
    )
    assert.ok(!html.includes("data-test-menu"))
    assert.ok(
      html.includes("intervalSeconds"),
      "Session maintenance still renders with a hidden menu"
    )
    assert.match(html, /--theme-accent:#654321/)
    assert.ok(
      html.includes("fixture-font-display") && html.includes("/alternate.svg")
    )
    assert.ok(!html.includes("fixture-font-body"))
  }
  assert.ok(
    (await page(dynamic, b))
      .replaceAll("<!-- -->", "")
      .includes("isolation-two English first"),
    "Dynamic page updates after invalidation"
  )
  own(await page("/en/account", b), b, a, "email")
  if (process.argv.includes("--admin")) {
    const { changeAdminAccess } =
      await import("../packages/auth/scripts/admin-access.mjs")
    await changeAdminAccess(db, "grant", b.email)
    const adminPort = await freePort()
    const adminOrigin = `http://localhost:${adminPort}`
    const adminEnv = {
      ...env,
      ADMIN_URL: `https://localhost:${adminPort}`,
      THEME_REVALIDATION_TIMEOUT_MS: "10000",
    }
    const admin = path.join(root, "apps/admin")
    const buildAdmin = spawn(
      process.execPath,
      [turbo, "run", "build", "--filter=admin", "--force", "--concurrency=1"],
      {
        cwd: root,
        env: adminEnv,
        stdio: "inherit",
      }
    )
    assert.equal(
      (await once(buildAdmin, "exit"))[0],
      0,
      "Admin production build failed"
    )
    assert.equal(
      await builtCssIncludes(admin, "--isolation-theme-css"),
      false,
      "Theme CSS stays out of Admin"
    )
    adminServer = spawn(
      process.execPath,
      [next, "start", "--hostname", "localhost", "--port", String(adminPort)],
      { cwd: admin, env: adminEnv, stdio: "inherit" }
    )
    const adminRequest = (url, options = {}) =>
      fetch(new URL(url, adminOrigin), {
        redirect: "manual",
        ...options,
        headers: { "x-test-client-ip": "127.0.0.1", ...options.headers },
        signal: AbortSignal.timeout(20000),
      })
    for (let n = 0; ; n++) {
      try {
        await adminRequest("/login")
        break
      } catch (error) {
        if (n === 40 || adminServer.exitCode !== null) throw error
        await setTimeout(250)
      }
    }
    const login = await adminRequest("/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        origin: adminEnv.ADMIN_URL,
        "content-type": "application/json",
      },
      body: JSON.stringify({ email: b.email, password: b.password }),
    })
    assert.equal(login.status, 200, "Admin test account authenticated")
    const cookie = login.headers
      .getSetCookie()
      .map((value) => value.split(";", 1)[0])
      .join("; ")
    assert.ok(cookie.includes(".session_token="), "Admin session cookie issued")
    const session = await adminRequest("/api/auth/get-session", {
      headers: { cookie },
    })
    assert.equal(
      (await session.json())?.user?.email,
      b.email,
      "Admin session accepted"
    )
    const screen = await adminRequest("/themes", { headers: { cookie } })
    assert.equal(
      screen.status,
      200,
      `Admin themes screen redirects to ${screen.headers.get("location") ?? "none"}`
    )
    const html = await screen.text()
    const forms = Array.from(
      html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g),
      (match) => match[0]
    )
    const saveForm = forms.find(
      (markup) =>
        markup.includes('name="setting:accent"') &&
        markup.includes('value="isolation-one"')
    )
    assert.ok(
      saveForm &&
        saveForm.includes('name="setting:font"') &&
        saveForm.includes('name="setting:hero"') &&
        saveForm.includes('name="setting:show-menu"'),
      "Admin renders declared settings"
    )
    const action = await form("isolation-one", {
      accent: "#010203",
      font: "body",
      hero: "",
      "show-menu": "true",
    })
    const unescape = (value) =>
      value.replace(
        /&quot;|&amp;|&#x27;|&lt;|&gt;/g,
        (entity) =>
          ({
            "&quot;": '"',
            "&amp;": "&",
            "&#x27;": "'",
            "&lt;": "<",
            "&gt;": ">",
          })[entity]
      )
    for (const input of saveForm.matchAll(/<input\b[^>]*>/g)) {
      const name = input[0].match(/\bname="(\$ACTION_[^"]+)"/)?.[1]
      if (name)
        action.append(
          name,
          unescape(input[0].match(/\bvalue="([^"]*)"/)?.[1] ?? "")
        )
    }
    assert.ok([...action.keys()].some((name) => name.startsWith("$ACTION_")))
    const anonymous = await adminRequest("/themes", {
      method: "POST",
      headers: { origin: adminEnv.ADMIN_URL },
      body: action,
    })
    await anonymous.text()
    assert.equal((await read()).settings["isolation-one"].accent, "#123456")
    const submitted = await adminRequest("/themes", {
      method: "POST",
      headers: { cookie, origin: adminEnv.ADMIN_URL },
      body: action,
    })
    await submitted.text()
    assert.equal(
      (await read()).settings["isolation-one"].accent,
      "#010203",
      "Authorized Admin form saved the inactive theme"
    )
    assert.equal((await read()).activeTheme, "isolation-two")
    console.log(
      "Verified Admin's rendered form, authorized submission and rejection without a session."
    )
  }
  const session = await request("/api/auth/get-session", {
    headers: { cookie: a.cookie },
  })
  assert.equal((await session.json()).user.email, a.email)
  const flight = await request("/en/account", {
    redirect: "follow",
    headers: { RSC: "1", cookie: b.cookie },
  })
  assert.match(flight.headers.get("content-type") ?? "", /text\/x-component/)
  own(await flight.text(), b, a, "email")
  assert.match(await page("/en/unpublished"), /noindex/)
  await activate("isolation-one")
  own(await page("/en", b), b, a, "name")
  const failed = await mutateTheme(
    db,
    "activate",
    await form("isolation-two"),
    async () => {
      throw new Error("Test transport failure")
    }
  )
  assert.equal(failed, "savedPending")
  const pending = await read()
  assert.ok(pending.revalidationPending)
  assert.deepEqual(pending.settings["isolation-two"], {
    accent: desired.accent,
    font: desired.font,
    hero: { kind: "asset", id: desired.hero },
    "show-menu": false,
  })
  const inactiveDraft = await form("isolation-one", {
    accent: "#123456",
    font: "body",
    hero: "",
    "show-menu": "true",
  })
  assert.equal(
    await mutateTheme(db, "save", inactiveDraft, inactiveInvalidation),
    "savedPending"
  )
  assert.equal(unexpectedInvalidations, 0)
  assert.equal(
    await completeRevalidation(db, pending.revision, invalidate),
    "savedPending"
  )
  assert.ok((await read()).revalidationPending)
  assert.equal(
    await completeRevalidation(db, (await read()).revision, invalidate),
    "saved"
  )
  assert.equal((await read()).revalidationPending, false)
  assert.ok(
    (await page("/en", b)).includes("--theme-accent:#654321"),
    "Switching back retains saved settings"
  )
  assert.equal(
    await mutateTheme(
      db,
      "save",
      await form("isolation-two", {
        ...desired,
        accent: "#abcdef",
        hero: "",
        font: "body",
      }),
      invalidate
    ),
    "saved"
  )
  const updated = await page("/en", b)
  assert.ok(
    updated.includes('data-store-theme="isolation-two"') &&
      updated.includes("--theme-accent:#abcdef")
  )
  assert.ok(
    updated.includes("fixture-font-body") && !updated.includes("/alternate.svg")
  )
  const signOut = await request("/api/auth/sign-out", {
    method: "POST",
    headers: {
      origin: publicOrigin,
      cookie: a.cookie,
      "content-type": "application/json",
    },
    body: "{}",
  })
  assert.equal(signOut.status, 200)
  const revoked = await page("/en/account", a)
  assert.ok(
    revoked.includes("NEXT_REDIRECT") && !revoked.includes(a.email),
    "A revoked session cannot reuse cached account output"
  )
  own(await page("/en/account", b), b, a, "email")
  console.log(
    "Verified session isolation, theme settings retention, revision conflicts, failed revalidation recovery and live storefront updates."
  )
} finally {
  for (const child of [adminServer, server])
    if (child && child.exitCode === null) {
      const stopped = once(child, "exit")
      child.kill()
      await stopped
    }
  try {
    await db.dropDatabase()
  } finally {
    await client.close()
  }
}
