import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { validateVariant } from "../src/catalog/variants/validation.ts"
const itemId = randomUUID(),
  otherItem = randomUUID(),
  color = randomUUID(),
  size = randomUUID(),
  red = randomUUID(),
  large = randomUUID()
const groups = [
  { id: color, itemId, valueIds: [red] },
  { id: size, itemId, valueIds: [large] },
]
const input = {
  status: "draft",
  sku: null,
  selections: { [color]: red, [size]: large },
}
test("combination identity is independent of input and group ordering and labels", () => {
  const a = validateVariant(input, itemId, groups)
  const b = validateVariant(
    { ...input, selections: { [size]: large, [color]: red } },
    itemId,
    [...groups].reverse()
  )
  assert.equal(a.combinationKey, b.combinationKey)
  assert.deepEqual(a.selections, b.selections)
})
test("variants reject missing, foreign and unknown values rather than generating combinations", () => {
  for (const raw of [
    { ...input, selections: { [color]: red } },
    { ...input, selections: { [color]: large, [size]: large } },
    { ...input, selections: { ...input.selections, [randomUUID()]: red } },
  ])
    assert.throws(() => validateVariant(raw, itemId, groups), {
      code: "invalidSelection",
    })
  assert.throws(() => validateVariant(input, otherItem, groups), {
    code: "invalidSelection",
  })
  assert.throws(
    () => validateVariant({ ...input, selections: {} }, itemId, []),
    { code: "invalidSelection" }
  )
})
test("SKU is optional, never generated, and preserves merchant case after normalization", () => {
  assert.equal(validateVariant(input, itemId, groups).sku, null)
  assert.equal(
    validateVariant({ ...input, sku: "  Code-A  " }, itemId, groups).sku,
    "Code-A"
  )
  for (const sku of ["", "  ", { $ne: null }, "bad\ncode"])
    assert.throws(() => validateVariant({ ...input, sku }, itemId, groups), {
      code: "invalid",
    })
  assert.throws(
    () => validateVariant({ ...input, price: 20 }, itemId, groups),
    { code: "invalid" }
  )
})
