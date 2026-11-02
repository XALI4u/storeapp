"use client"
import { useEffect, useState } from "react"

export function useSetupToken() {
  const [token, setToken] = useState<string | null>()
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1))
    const raw = hash.get("token")
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Capture a client-only secret before clearing the URL; keep it out of global stores.
    setToken((previous) => (previous === undefined ? raw : previous))
    if (hash.has("token"))
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname + window.location.search
      )
  }, [])
  return { token, clearToken: () => setToken(null) }
}
