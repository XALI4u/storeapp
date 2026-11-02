export type SetupPolicy = {
  tokenTtlSeconds: number
  sessionTtlSeconds: number
  rateWindowSeconds: number
  rateMax: number
}

export function readSetupPolicy(
  env: Readonly<Record<string, string | undefined>>
): SetupPolicy {
  function positive(key: string) {
    const raw = env[key]
    if (
      !raw ||
      !/^\d+$/.test(raw) ||
      !Number.isSafeInteger(Number(raw)) ||
      Number(raw) <= 0
    )
      throw new Error(`Invalid setup configuration: ${key}`)
    return Number(raw)
  }
  return {
    tokenTtlSeconds: positive("SETUP_TOKEN_TTL_SECONDS"),
    sessionTtlSeconds: positive("SETUP_SESSION_TTL_SECONDS"),
    rateWindowSeconds: positive("SETUP_RATE_LIMIT_WINDOW_SECONDS"),
    rateMax: positive("SETUP_RATE_LIMIT_MAX_REQUESTS"),
  }
}
