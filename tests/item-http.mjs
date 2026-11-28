import assert from "node:assert/strict"
import path from "node:path"
import { tmpdir } from "node:os"
import { execFile, spawn } from "node:child_process"
import { promisify } from "node:util"
import { once } from "node:events"
import { createRequire } from "node:module"
import { randomUUID, randomBytes } from "node:crypto"
import { rm, readFile } from "node:fs/promises"
import { createServer } from "node:net"
import { setTimeout as delay } from "node:timers/promises"
const root = process.cwd()
if (process.argv.includes("--run")) {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ["tests/theme-authoring-http.mjs", "--prepare", "--copy-dependencies"],
    { cwd: root, maxBuffer: 1024 * 1024 }
  )
  const workspace = path.resolve(stdout.trim())
  assert.equal(
    path.dirname(workspace).toLowerCase(),
    path.resolve(tmpdir()).toLowerCase()
  )
  assert.match(path.basename(workspace), /^storeapp-authoring-[a-f0-9]{32}$/)
  try {
    const child = spawn(
      process.execPath,
      ["--conditions=react-server", "tests/item-http.mjs", "--execute"],
      { cwd: workspace, stdio: "inherit", windowsHide: true }
    )
    assert.equal((await once(child, "exit"))[0], 0)
  } finally {
    await rm(workspace, { recursive: true, force: true, maxRetries: 3 })
  }
  process.exit(0)
}
assert.ok(process.argv.includes("--execute"))
assert.equal(
  path.dirname(root).toLowerCase(),
  path.resolve(tmpdir()).toLowerCase()
)
assert.match(path.basename(root), /^storeapp-authoring-[a-f0-9]{32}$/)
const require = createRequire(path.join(root, "packages/database/package.json"))
const { MongoClient } = require("mongodb")
const uri = process.env.MONGODB_THEME_TEST_URI ?? "mongodb://localhost:27017/"
assert.match(uri, /^mongodb:\/\/(?:localhost|127\.0\.0\.1):\d+\/$/)
const database = `storeapp_items_http_${randomUUID().replaceAll("-", "")}`
const client = new MongoClient(uri),
  db = client.db(database)
async function freePort() {
  const server = createServer().listen(0, "127.0.0.1")
  await once(server, "listening")
  const port = server.address().port
  await new Promise((resolve) => server.close(resolve))
  return port
}
const port = await freePort(),
  adminPort = await freePort()
const origin = `http://127.0.0.1:${port}`,
  adminOrigin = `http://localhost:${adminPort}`,
  secret = randomBytes(32).toString("hex")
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

const children = [],
  failures = []
async function run(args, cwd = root) {
  const child = spawn(process.execPath, args, {
    cwd,
    env,
    stdio: "inherit",
    windowsHide: true,
  })
  assert.equal((await once(child, "exit"))[0], 0, args.join(" "))
}
const request = (base, route, options = {}) =>
  fetch(new URL(route, base), {
    redirect: "manual",
    ...options,
    headers: { "x-test-client-ip": "127.0.0.1", ...options.headers },
    signal: AbortSignal.timeout(30000),
  })
async function start(app, port, base) {
  const next = createRequire(
    path.join(root, `apps/${app}/package.json`)
  ).resolve("next/dist/bin/next")
  const child = spawn(
    process.execPath,
    [
      next,
      "start",
      "--hostname",
      new URL(base).hostname,
      "--port",
      String(port),
    ],
    {
      cwd: path.join(root, `apps/${app}`),
      env,
      stdio: ["ignore", "inherit", "pipe"],
      windowsHide: true,
    }
  )
  children.push(child)
  child.stderr.on("data", (chunk) => {
    const text = chunk.toString()
    process.stderr.write(text)
    if (
      /blocking-prerender-metadata-runtime|NEXT_STATIC_GEN_BAILOUT/.test(text)
    )
      failures.push(text)
  })
  for (let attempt = 0; ; attempt++) {
    try {
      await request(base, "/favicon.ico")
      return
    } catch (error) {
      if (attempt === 90 || child.exitCode !== null) throw error
      await delay(300)
    }
  }
}
const text = (name, slug) => ({
  name,
  slug,
  description: "Product description",
  seoTitle: `${name} SEO`,
  seoDescription: "Product search description",
  imageAlt: "",
})
let serviceClient
try {
  await client.connect()
  await run(["scripts/themes.mjs", "sync"])
  const { getInitialPresentation } =
    await import("../packages/themes/src/catalog.ts")
  const initial = getInitialPresentation()
  await db.collection("storeInstallation").insertOne({
    key: "store",
    status: "complete",
    storeName: "Catalog HTTP fixture",
    defaultLocale: "ar",
    timeZone: "Asia/Riyadh",
  })
  await db.collection("storePresentation").insertOne({
    _id: "store",
    ...initial,
    activeTheme: "canvas",
    revision: 0,
    revalidationPending: false,
  })
  const turbo = createRequire(path.join(root, "package.json")).resolve(
    "turbo/bin/turbo"
  )
  for (const app of ["storefront", "admin"])
    await run([turbo, "run", "build", `--filter=${app}`, "--cache=local:w"])
  await start("storefront", port, origin)
  await start("admin", adminPort, adminOrigin)
  const { createItemService } =
    await import("../packages/commerce/src/catalog/items/server.ts")
  const { createCategoryService } =
    await import("../packages/commerce/src/catalog/categories/server.ts")
  const { getDatabase } = await import("../packages/database/src/server.ts")
  serviceClient = getDatabase({ uri, name: database }).client
  const service = createItemService({
    database: { uri, name: database },
    locales: ["ar", "en"],
    authorize: async () => "http-test",
  })
  const categories = createCategoryService({
    database: { uri, name: database },
    locales: ["ar", "en"],
    authorize: async () => "http-test",
  })
  let item = await service.save(null, null, {
    status: "draft",
    imageId: null,
    translations: {
      ar: text("منتج الاختبار", "منتج"),
      en: text("HTTP Product", "http-product"),
    },
  })
  const missing = await (await request(origin, "/en/p/http-product")).text()
  assert.ok(
    missing.includes("noindex") &&
      !missing.includes(
        '<h1 class="text-4xl font-semibold break-words">HTTP Product'
      )
  )
  item = await service.save(item.id, item.revision, {
    status: "published",
    imageId: null,
    translations: item.translations,
  })
  async function invalidate(domain = "items") {
    const response = await request(origin, `/api/${domain}/revalidate`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}` },
    })
    assert.equal(response.status, 204)
  }
  assert.equal(
    (await request(origin, "/api/items/revalidate", { method: "POST" })).status,
    401
  )
  await invalidate()
  const category = await categories.save(null, null, {
    parentId: null,
    position: 0,
    status: "published",
    imageId: null,
    translations: {
      ar: text("تصنيف الاختبار", "تصنيف"),
      en: text("HTTP Category", "http-category"),
    },
  })
  const linked = await service.linkCategory(
    item.id,
    category.id,
    item.revision,
    true
  )
  item = { ...item, revision: linked.revision }
  await invalidate()
  await invalidate("categories")
  const { createCommerceService } =
    await import("../packages/commerce/src/catalog/variants/server.ts")
  const commerce = createCommerceService({
    database: { uri, name: database },
    locales: ["ar", "en"],
    authorize: async () => "http-test",
  })
  const group = await commerce.saveOption(item.id, null, null, null, {
    ar: "اللون",
    en: "Color",
  })
  const red = await commerce.saveOption(item.id, group.id, null, null, {
    ar: "أحمر",
    en: "Red",
  })
  const variant = await commerce.saveVariant(item.id, null, null, {
    status: "published",
    sku: "Private-SKU",
    selections: { [group.id]: red.id },
  })
  const variantOffer = await commerce.saveOffer(item.id, null, null, {
    variantId: variant.id,
    status: "published",
    mode: "made-to-order",
    labels: { ar: "تجهيز حسب الطلب", en: "Prepared to order" },
  })
  const baseOffer = await commerce.saveOffer(item.id, null, null, {
    variantId: null,
    status: "published",
    mode: "ready",
    labels: { ar: "جاهز للتجهيز", en: "Ready preparation" },
  })
  await invalidate()
  const { createMarketService } =
    await import("../packages/commerce/src/markets/server.ts")
  const { createPricingService } =
    await import("../packages/commerce/src/pricing/server.ts")
  const { parseMoney, formatMoney } =
    await import("../packages/commerce/src/money/contracts.ts")
  const markets = createMarketService({
    database: { uri, name: database },
    locales: ["ar", "en"],
    authorize: async () => "http-test",
  })
  const prices = createPricingService({
    database: { uri, name: database },
    authorize: async () => "http-test",
  })
  const marketInput = {
    country: "US",
    currency: "USD",
    displayCurrencies: ["USD", "JPY"],
    taxPolicy: "inclusive",
    enabled: true,
    labels: { ar: "سوق القبول", en: "Acceptance market" },
  }
  let market = await markets.save(null, null, marketInput)
  const basePrice = await prices.save(null, null, {
    offerId: baseOffer.id,
    marketId: market.id,
    currency: "USD",
    decimal: "12.34",
    enabled: true,
  })
  let variantPrice = await prices.save(null, null, {
    offerId: variantOffer.id,
    marketId: market.id,
    currency: "USD",
    decimal: "25",
    enabled: true,
  })
  assert.ok(basePrice.id)
  await invalidate("markets")
  await invalidate("pricing")
  for (const theme of ["canvas"]) {
    await db
      .collection("storePresentation")
      .updateOne(
        { _id: "store" },
        { $set: { activeTheme: theme }, $inc: { revision: 1 } }
      )
    await invalidate("themes")
    for (const [locale, slug, name] of [
      ["en", "http-product", "HTTP Product"],
      ["ar", "منتج", "منتج الاختبار"],
    ]) {
      const response = await request(
        origin,
        `/${locale}/p/${encodeURIComponent(slug)}`
      )
      assert.equal(response.status, 200)
      const html = await response.text()
      assert.ok(html.includes(name))
      assert.ok(html.includes(`<title>${name} SEO</title>`))
      assert.ok(/hrefLang="en"/i.test(html) && /hrefLang="ar"/i.test(html))
      assert.ok(html.includes(`data-store-theme=\"${theme}\"`))
      assert.ok(!html.includes("http-test"))
      assert.ok(
        html.includes(
          locale === "en"
            ? theme === "canvas"
              ? "Country and currency"
              : "Ready preparation"
            : theme === "canvas"
              ? "الدولة والعملة"
              : "جاهز للتجهيز"
        )
      )
      const selectedHtml = await (
        await request(
          origin,
          `/${locale}/p/${encodeURIComponent(slug)}?variant=${variant.id}`
        )
      ).text()
      assert.ok(
        selectedHtml.includes(
          locale === "en"
            ? theme === "canvas"
              ? "Made to order"
              : "Prepared to order"
            : theme === "canvas"
              ? "حسب الطلب"
              : "تجهيز حسب الطلب"
        )
      )
      assert.ok(selectedHtml.includes(locale === "en" ? "Color" : "اللون"))
      assert.ok(!selectedHtml.includes("Private-SKU"))
      const priced = await (
        await request(
          origin,
          `/${locale}/p/${encodeURIComponent(slug)}?variant=${variant.id}&market=${market.id}`
        )
      ).text()
      assert.ok(priced.includes(formatMoney(parseMoney("25", "USD"), locale)))
      if (theme === "canvas") {
        assert.ok(
          priced.includes(locale === "en" ? "Add to cart" : "أضف للسلة")
        )
        assert.ok(priced.includes('aria-current="true"'))
      }
      if (theme === "canvas") {
        const path = `/${locale}/p/${encodeURIComponent(slug)}?variant=${variant.id}`
        const detected = await (
          await request(origin, path, {
            headers: { "x-vercel-ip-country": market.country },
          })
        ).text()
        assert.ok(
          detected.includes(formatMoney(parseMoney("25", "USD"), locale))
        )
        const preferred = await (
          await request(origin, path, {
            headers: {
              "x-vercel-ip-country": market.country,
              cookie: `storeapp-market=${market.country}%3AJPY`,
            },
          })
        ).text()
        assert.ok(
          !preferred.includes(formatMoney(parseMoney("25", "USD"), locale))
        )
      }
      const missingCurrencyPrice = await (
        await request(
          origin,
          `/${locale}/p/${encodeURIComponent(slug)}?variant=${variant.id}&market=${market.id}&currency=JPY`
        )
      ).text()
      assert.ok(
        missingCurrencyPrice.includes(
          locale === "en" ? "This offer is unavailable" : "هذا العرض غير متاح"
        )
      )

      assert.ok(
        (await (await request(origin, `/${locale}`)).text()).includes(
          `/p/${encodeURIComponent(slug)}`
        )
      )
    }
    assert.ok(
      (await (await request(origin, "/en/c/http-category")).text()).includes(
        "HTTP Product"
      )
    )
  }
  variantPrice = await prices.save(variantPrice.id, variantPrice.revision, {
    offerId: variantOffer.id,
    marketId: market.id,
    currency: "USD",
    decimal: "26",
    enabled: true,
  })
  await invalidate("pricing")
  assert.ok(
    (
      await (
        await request(
          origin,
          `/en/p/http-product?variant=${variant.id}&market=${market.id}`
        )
      ).text()
    ).includes("$26.00")
  )
  market = await markets.save(market.id, market.revision, {
    ...marketInput,
    enabled: false,
  })
  await invalidate("markets")
  assert.ok(
    (
      await (
        await request(
          origin,
          `/en/p/http-product?variant=${variant.id}&market=${market.id}`
        )
      ).text()
    ).includes("This offer is unavailable in the selected market or currency.")
  )
  market = await markets.save(market.id, market.revision, marketInput)
  await invalidate("markets")
  const robots = await (await request(origin, "/robots.txt")).text()
  assert.ok(robots.includes("/sitemaps/items/sitemap/0.xml"))
  const sitemapPath = "/sitemaps/items/sitemap/0.xml"
  assert.ok(
    (await (await request(origin, sitemapPath)).text()).includes(
      "/en/p/http-product"
    )
  )
  const changed = await service.save(item.id, item.revision, {
    status: "published",
    imageId: null,
    translations: {
      ...item.translations,
      en: {
        ...item.translations.en,
        name: "Changed Product",
        seoTitle: "Changed Product SEO",
      },
    },
  })
  item = changed
  await invalidate()
  assert.ok(
    (await (await request(origin, "/en/p/http-product")).text()).includes(
      "<title>Changed Product SEO</title>"
    )
  )
  // Real authentication and current grants, with the existing session retained.
  const password = randomBytes(24).toString("hex"),
    email = "items-http@example.test"
  const signup = await request(origin, "/api/auth/sign-up/email", {
    method: "POST",
    headers: { origin: env.STOREFRONT_URL, "content-type": "application/json" },
    body: JSON.stringify({ name: "HTTP tester", email, password }),
  })
  assert.equal(signup.status, 200)
  const userId = (await signup.json()).user.id
  const customerCookie = signup.headers
    .getSetCookie()
    .map((value) => value.split(";", 1)[0])
    .join("; ")
  assert.ok(customerCookie)
  const actionManifest = JSON.parse(
    await readFile(
      path.join(
        root,
        "apps/storefront/.next/server/server-reference-manifest.json"
      ),
      "utf8"
    )
  )
  const actionId = (name) => {
    const entry = Object.entries(actionManifest.node).find(
      ([, value]) =>
        value.exportedName === name &&
        value.filename
          .replaceAll("\\", "/")
          .endsWith("features/cart/actions.ts")
    )
    assert.ok(entry, `Cart action ${name} is exposed by the host`)
    return entry[0]
  }
  async function cartAction(
    name,
    args,
    cookie = customerCookie,
    actionOrigin = env.STOREFRONT_URL
  ) {
    const response = await request(origin, "/en/cart", {
      method: "POST",
      headers: {
        origin: actionOrigin,
        cookie,
        "next-action": actionId(name),
        "content-type": "text/plain;charset=UTF-8",
      },
      body: JSON.stringify(args),
    })
    const body = await response.text()
    return { response, body }
  }
  const add = {
    kind: "add",
    offerId: baseOffer.id,
    marketId: market.id,
    currency: "USD",
    quantity: 2,
    operationId: randomUUID(),
  }
  assert.ok(
    (await cartAction("mutateCart", ["en", add], "")).body.includes(
      '"status":"unauthenticated"'
    )
  )
  assert.ok(
    (await cartAction("mutateCart", ["en", add])).body.includes(
      '"status":"saved"'
    )
  )
  assert.ok(
    (await cartAction("mutateCart", ["en", add])).body.includes(
      '"status":"saved"'
    )
  )
  const storedCart = await db.collection("carts").findOne({ userId })
  assert.ok(storedCart)
  assert.equal(storedCart.revision, 1)
  assert.equal(
    (await db.collection("cartLines").findOne({ cartId: storedCart._id }))
      .quantity,
    2
  )
  assert.ok(
    (
      await cartAction("mutateCart", ["en", { ...add, total: "0" }])
    ).body.includes('"status":"invalid"')
  )
  assert.equal(
    (
      await cartAction(
        "mutateCart",
        ["en", { ...add, operationId: randomUUID() }],
        customerCookie,
        "https://untrusted.example.test"
      )
    ).response.status,
    500
  )
  assert.equal(
    (await db.collection("cartLines").findOne({ cartId: storedCart._id }))
      .quantity,
    2
  )
  const secondSignup = await request(origin, "/api/auth/sign-up/email", {
    method: "POST",
    headers: { origin: env.STOREFRONT_URL, "content-type": "application/json" },
    body: JSON.stringify({
      name: "Other HTTP customer",
      email: "other-cart@example.test",
      password,
    }),
  })
  assert.equal(secondSignup.status, 200)
  const otherCookie = secondSignup.headers
    .getSetCookie()
    .map((value) => value.split(";", 1)[0])
    .join("; ")
  const otherRead = await cartAction(
    "readCart",
    ["en", null, null],
    otherCookie
  )
  assert.ok(otherRead.body.includes('"lines":[]'))
  assert.ok(!otherRead.body.includes(baseOffer.id))
  for (const theme of ["canvas"]) {
    await db
      .collection("storePresentation")
      .updateOne(
        { _id: "store" },
        { $set: { activeTheme: theme }, $inc: { revision: 1 } }
      )
    await invalidate("themes")
    for (const locale of ["ar", "en"]) {
      for (const page of ["cart", "checkout"]) {
        const pageHtml = await (
          await request(origin, `/${locale}/${page}`, {
            headers: { cookie: customerCookie },
          })
        ).text()
        assert.ok(pageHtml.includes('name="robots" content="noindex'))
        assert.ok(
          pageHtml.includes(
            locale === "en" ? "Ready preparation" : "جاهز للتجهيز"
          )
        )
        assert.ok(
          pageHtml.includes(formatMoney(parseMoney("24.68", "USD"), locale))
        )
        assert.ok(
          pageHtml.includes('"purchaseAvailable\\":false') ||
            pageHtml.includes('\\"purchaseAvailable\\":false')
        )
        assert.ok(
          !pageHtml.includes(userId) && !pageHtml.includes("Private-SKU")
        )
        const guestHtml = await (
          await request(origin, `/${locale}/${page}`)
        ).text()
        assert.ok(
          guestHtml.includes(
            locale === "en"
              ? "Sign in to use your account cart."
              : "سجل دخولك لاستخدام سلة حسابك."
          )
        )
        assert.ok(!guestHtml.includes(baseOffer.id))
      }
    }
  }
  assert.ok(
    (
      await cartAction("mutateCart", [
        "en",
        { kind: "market", marketId: market.id, currency: "JPY", revision: 1 },
      ])
    ).body.includes('"status":"saved"')
  )
  const unavailableCart = await cartAction("readCart", ["en", null, null])
  assert.ok(unavailableCart.body.includes('"available":false'))
  assert.equal(
    await db.collection("cartLines").countDocuments({ cartId: storedCart._id }),
    1
  )
  assert.ok(
    (
      await cartAction("mutateCart", [
        "en",
        { kind: "market", marketId: market.id, currency: "USD", revision: 2 },
      ])
    ).body.includes('"status":"saved"')
  )
  assert.ok(
    (
      await cartAction("mutateCart", [
        "en",
        { kind: "quantity", offerId: baseOffer.id, revision: 3, quantity: 3 },
      ])
    ).body.includes('"status":"saved"')
  )
  assert.ok(
    (await cartAction("readCart", ["en", null, null])).body.includes("$37.02")
  )
  assert.ok(
    (
      await cartAction("mutateCart", [
        "en",
        { kind: "remove", offerId: baseOffer.id, revision: 4 },
      ])
    ).body.includes('"status":"saved"')
  )
  assert.equal(
    await db.collection("cartLines").countDocuments({ cartId: storedCart._id }),
    0
  )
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
  let html = await (
    await request(adminOrigin, "/products/new", {
      headers: { cookie: `${cookie}; admin-locale=en` },
    })
  ).text()
  assert.ok(!html.includes('id="item-name"'))
  await db.collection("accessGrants").updateOne(
    { userId },
    {
      $addToSet: {
        capabilities: {
          $each: [
            "catalog:read",
            "catalog:write",
            "catalog:publish",
            "catalog:delete",
            "categories:read",
          ],
        },
      },
    }
  )
  await db.collection("accessGrants").updateOne(
    { userId },
    {
      $addToSet: {
        capabilities: {
          $each: [
            "offers:read",
            "offers:write",
            "offers:publish",
            "offers:delete",
            "markets:read",
            "markets:write",
            "pricing:read",
            "pricing:write",
          ],
        },
      },
    }
  )
  for (const locale of ["ar", "en"]) {
    const headers = { cookie: `${cookie}; admin-locale=${locale}` }
    html = await (
      await request(adminOrigin, `/products/${item.id}`, { headers })
    ).text()
    const marketsHtml = await (
      await request(adminOrigin, "/markets", { headers })
    ).text()
    assert.ok(
      marketsHtml.includes('id="market-country"') &&
        marketsHtml.includes('id="market-tax"')
    )
    const pricingHtml = await (
      await request(adminOrigin, `/pricing?offer=${baseOffer.id}`, { headers })
    ).text()
    assert.ok(pricingHtml.includes('id="price-amount"'))
    for (const [section, field] of [
      ["groups", "simple-sku"],
      ["variants", "variant-sku"],
      ["offers", "offer-mode"],
    ]) {
      const commerceHtml = await (
        await request(
          adminOrigin,
          `/products/${item.id}/commerce?section=${section}`,
          { headers }
        )
      ).text()
      assert.ok(commerceHtml.includes(`id="${field}"`))
    }
    assert.ok(
      html.includes('id="item-name"') &&
        html.includes('id="item-status"') &&
        html.includes('id="offer-mode"')
    )
    assert.ok(
      (
        await (await request(adminOrigin, "/products/new", { headers })).text()
      ).includes('id="item-name"')
    )
    assert.ok(
      (
        await (await request(adminOrigin, "/products", { headers })).text()
      ).includes(`/products/${item.id}`)
    )
  }
  await db
    .collection("accessGrants")
    .updateOne({ userId }, { $pull: { capabilities: "catalog:read" } })
  assert.ok(
    !(
      await (
        await request(adminOrigin, `/products/${item.id}`, {
          headers: { cookie },
        })
      ).text()
    ).includes('id="item-name"')
  )
  await service.save(item.id, item.revision, {
    status: "archived",
    imageId: null,
    translations: item.translations,
  })
  await invalidate()
  assert.ok(
    !(await (await request(origin, sitemapPath)).text()).includes(
      "/en/p/http-product"
    )
  )
  html = await (await request(origin, "/en/p/http-product")).text()
  assert.ok(html.includes("noindex"))
  assert.ok(!html.includes("<title>Changed Product SEO</title>"))
  assert.deepEqual(failures, [])
  console.log(
    "Product acceptance passed: Canvas, both languages, real admin authentication/grants, publication, translated slugs, lists, metadata, sitemap, variants, physical offers, exact market pricing and invalidation without rebuild."
  )
} finally {
  for (const child of children.reverse())
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit")
      child.kill()
      await exited
    }
  await serviceClient?.close()
  await db.dropDatabase()
  await client.close()
}
