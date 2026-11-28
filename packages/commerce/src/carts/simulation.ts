import "server-only"

export function checkoutSimulationEnabled(
  uri: string,
  env: Readonly<Record<string, string | undefined>>
) {
  return (
    env.NODE_ENV === "development" &&
    env.VERCEL !== "1" &&
    /^mongodb:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/.test(uri)
  )
}
