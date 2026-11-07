import assert from "node:assert/strict"
import test from "node:test"
import { readFile, writeFile, unlink, mkdir } from "node:fs/promises"
import { randomUUID } from "node:crypto"
import { parseEnv, promisify } from "node:util"
import { execFile } from "node:child_process"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
const require = createRequire(
  new URL("../apps/admin/package.json", import.meta.url)
)
const load = (id) => import(pathToFileURL(require.resolve(id)).href)
const run = promisify(execFile)

test("completed installations can initialize missing presentation and safely retry after cache failure", async () => {
  const env = parseEnv(
    await readFile(new URL("../apps/admin/.env.local", import.meta.url), "utf8")
  )
  const { getDatabase } = await load("@workspace/database/server")
  const { readPresentation, activatePresentation } = await load(
    "@workspace/database/store"
  )
  const { INSTALLATION_COLLECTION, INSTALLATION_KEY } = await load(
    "@workspace/database/store-contract"
  )
  const { getInitialPresentation, registeredThemes, themeId } = await load(
    "@workspace/themes/catalog"
  )
  const id = randomUUID().replaceAll("-", "")
  const name = `storeapp_theme_test_${id}`
  const file = new URL(`../.local/theme-init-test-${id}.env`, import.meta.url)
  const { client, db } = getDatabase({
    uri: env.MONGODB_TEST_URI || env.MONGODB_URI,
    name,
  })
  await mkdir(new URL("../.local/", import.meta.url), { recursive: true })
  await writeFile(
    file,
    `NODE_ENV=production\nMONGODB_URI=${JSON.stringify(env.MONGODB_TEST_URI || env.MONGODB_URI)}\nMONGODB_DATABASE=${name}\n`
  )
  async function initialize() {
    try {
      await run(
        process.execPath,
        [
          "--conditions=react-server",
          "scripts/initialize-themes.mjs",
          "--env-file",
          `.local/theme-init-test-${id}.env`,
        ],
        { cwd: new URL("../", import.meta.url), timeout: 30000 }
      )
      assert.fail("Missing cache target must report a pending refresh")
    } catch (error) {
      assert.equal(error.code, 1)
      return error
    }
  }
  try {
    await initialize()
    await assert.rejects(readPresentation(db), /THEMES_NOT_INITIALIZED/)
    await db.collection(INSTALLATION_COLLECTION).insertOne({
      key: INSTALLATION_KEY,
      status: "complete",
      storeName: "Fixture",
    })
    const initial = await initialize()
    assert.match(initial.stdout, /existing selection\/settings preserved/)
    assert.match(initial.stderr, /cache refresh is pending/)
    let state = await readPresentation(db)
    assert.equal(state.activeTheme, getInitialPresentation().activeTheme)
    assert.equal(state.revalidationPending, true)
    assert.equal(await db.collection("user").countDocuments(), 0)
    const alternative = registeredThemes.find(
      (entry) => themeId(entry) !== state.activeTheme
    )
    await activatePresentation(db, themeId(alternative), {
      ...alternative.defaultSettings,
      accent: "#123456",
    })
    await initialize()
    state = await readPresentation(db)
    assert.equal(state.activeTheme, themeId(alternative))
    assert.equal(state.settings[themeId(alternative)].accent, "#123456")
    assert.equal(state.revalidationPending, true)
  } finally {
    await db.dropDatabase()
    await client.close()
    await unlink(file)
  }
})
