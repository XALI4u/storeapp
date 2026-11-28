export const paymentUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

export async function lookup(
  fetcher: typeof fetch,
  url: string,
  headers: Record<string, string>,
  errorCode: string,
  signal?: AbortSignal
): Promise<unknown> {
  const response = await fetcher(url, {
    headers,
    redirect: "error",
    cache: "no-store",
    signal,
  })
  if (!response.ok) throw new Error(errorCode + "_LOOKUP_FAILED")
  return response.json().catch(() => {
    throw new Error("INVALID_" + errorCode + "_RESPONSE")
  })
}
