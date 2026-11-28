// OTO requires a mobile contact. Saudi national numbers follow CST's national numbering plan.
export function normalizeOtoMobile(value: string, country: string) {
  const digits = value
    .replace(/[٠-٩۰-۹]/gu, (digit) => String(digit.charCodeAt(0) & 15))
    .trim()
    .replace(/[\s()-]/gu, "")
  if (country === "SA") {
    const national = /^(?:0|\+966|00966|966)?(5\d{8})$/.exec(digits)?.[1]
    return national ? "+966" + national : null
  }
  const international = digits.replace(/^00/, "+")
  return /^\+[1-9]\d{6,14}$/.test(international) ? international : null
}
