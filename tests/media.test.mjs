import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { fileURLToPath } from "node:url"
import test from "node:test"

const admin = new URL("../apps/admin/", import.meta.url)
const sharp = createRequire(new URL("package.json", admin))("sharp")
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("@/"))
      specifier = new URL(`${specifier.slice(2)}.ts`, admin).href
    else if (
      specifier.startsWith("./") &&
      context.parentURL?.startsWith(admin.href)
    ) {
      const candidate = new URL(`${specifier}.ts`, context.parentURL)
      if (existsSync(fileURLToPath(candidate))) specifier = candidate.href
    }
    return next(specifier, context)
  },
})
test.after(() => hooks.deregister())

const { validateImage } = await import(
  new URL("features/media/image.ts", admin)
)
const { imagePolicy } = await import(new URL("features/media/policy.ts", admin))
const png = await sharp({
  create: { width: 24, height: 16, channels: 3, background: "red" },
})
  .png()
  .toBuffer()
const request = (body = png, contentType = "image/png") =>
  new Request("http://localhost/media", {
    method: "PUT",
    body,
    headers: { "content-type": contentType },
  })

test("validated images are decoded within the approved policy", async () => {
  const result = await validateImage(request())
  assert.equal(result.width, 24)
  assert.equal(result.height, 16)
  assert.deepEqual(result.body, png)
  await assert.rejects(validateImage(request(png, "image/jpeg")), {
    code: "invalid",
  })
  await assert.rejects(validateImage(request(Buffer.from("<svg/>"))), {
    code: "invalid",
  })
  await assert.rejects(validateImage(request(png.subarray(0, 32))), {
    code: "invalid",
  })
  await assert.rejects(
    validateImage(request(Buffer.alloc(imagePolicy.maxBytes + 1))),
    { code: "tooLarge" }
  )
  const wide = await sharp({
    create: {
      width: imagePolicy.maxDimension + 1,
      height: 1,
      channels: 3,
      background: "red",
    },
  })
    .png()
    .toBuffer()
  await assert.rejects(validateImage(request(wide)), { code: "tooLarge" })
})
