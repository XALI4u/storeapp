import "server-only"

export function isOtoToken(value: unknown): value is string {
  return typeof value === "string" && /^[!-~]+$/.test(value)
}

export function createOtoAuth({
  refreshToken,
  refresh,
}: {
  refreshToken: string
  refresh: (body: string) => Promise<Response>
}) {
  if (!isOtoToken(refreshToken)) throw new Error("INVALID_OTO_REFRESH_TOKEN")

  type Token = { value: string; expiresAt: number }
  let current: Token | undefined
  let pending: Promise<Token> | undefined

  async function requestToken(): Promise<Token> {
    const requestedAt = Date.now()
    const response = await refresh(
      JSON.stringify({ refresh_token: refreshToken })
    )
    if (!response.ok) throw new Error("OTO_AUTH_FAILED")

    const data: unknown = await response.json().catch(() => undefined)
    if (
      !data ||
      typeof data !== "object" ||
      !("success" in data) ||
      data.success !== true ||
      !("access_token" in data) ||
      !isOtoToken(data.access_token) ||
      !("expires_in" in data) ||
      typeof data.expires_in !== "string" ||
      !/^\d+$/.test(data.expires_in)
    )
      throw new Error("INVALID_OTO_AUTH_RESPONSE")

    const expiresAt = requestedAt + Number(data.expires_in) * 1000
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now())
      throw new Error("INVALID_OTO_AUTH_RESPONSE")
    return { value: data.access_token, expiresAt }
  }

  return {
    async getToken(minimumValidityMs: number) {
      if (current && current.expiresAt > Date.now() + minimumValidityMs)
        return current

      pending ??= requestToken().finally(() => {
        pending = undefined
      })
      const token = await pending
      if (token.expiresAt <= Date.now() + minimumValidityMs)
        throw new Error("OTO_TOKEN_EXPIRES_TOO_SOON")
      current = token
      return token
    },
    invalidate(token: Token) {
      if (current === token) current = undefined
    },
  }
}
