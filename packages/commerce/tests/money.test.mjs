import test from "node:test"
import assert from "node:assert/strict"
import {
  parseMoney,
  decimalMoney,
  formatMoney,
  moneyFromMinor,
} from "../src/money/contracts.ts"
test("explicit currency precision and exact decimal parsing", () => {
  assert.equal(parseMoney("10", "JPY").minor, "10")
  assert.equal(parseMoney("0.001", "KWD").minor, "1")
  assert.equal(parseMoney("1.2345", "CLF").minor, "12345")
  assert.equal(parseMoney("0", "SAR").minor, "0")
  for (const [value, currency] of [
    ["1.1", "JPY"],
    ["1.001", "USD"],
    ["1", "ZZZ"],
    [1, "USD"],
    ["-1", "USD"],
    ["1e2", "USD"],
    ["NaN", "USD"],
    ["1,20", "USD"],
  ])
    assert.throws(() => parseMoney(value, currency))
})
test("large money values retain exact digits when formatted", () => {
  const money = parseMoney("9007199254740993123456789.12", "USD")
  assert.equal(decimalMoney(money), "9007199254740993123456789.12")
  assert.match(
    formatMoney(money, "en"),
    /9,007,199,254,740,993,123,456,789\.12/
  )
  assert.ok(formatMoney(money, "ar-u-nu-arab").includes("١٢"))
  assert.throws(() => moneyFromMinor("1", "JPY", 2))
})
