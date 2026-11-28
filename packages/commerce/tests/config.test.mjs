import assert from "node:assert/strict"
import test from "node:test"
import { readStockHoldWindow } from "../src/inventory/config.ts"

test("stock hold window defaults to thirty minutes and allows an explicit override", () => {
  assert.equal(readStockHoldWindow({}), 1_800_000)
  assert.equal(
    readStockHoldWindow({ CHECKOUT_STOCK_HOLD_MINUTES: "45" }),
    2_700_000
  )
  for (const value of ["", "0", "-1", "1.5", "2e1", "999999999999999999999"])
    assert.throws(
      () => readStockHoldWindow({ CHECKOUT_STOCK_HOLD_MINUTES: value }),
      /INVALID_CHECKOUT_STOCK_HOLD_MINUTES/
    )
})
