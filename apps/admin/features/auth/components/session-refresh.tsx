"use client"

import { useEffect } from "react"
import { useRouter } from "@/i18n/navigation"
import { AUTH_URLS } from "@workspace/auth/paths"

/** Renewal writes its cookie through HTTP; RSC only reads the current session. */
export function SessionRefresh({
  intervalSeconds,
}: {
  intervalSeconds: number
}) {
  const router = useRouter()
  useEffect(() => {
    const controller = new AbortController()
    let refreshing = false
    async function renew() {
      if (document.visibilityState !== "visible" || refreshing) return
      refreshing = true
      try {
        const response = await fetch(AUTH_URLS.session, {
          cache: "no-store",
          signal: controller.signal,
        })
        if (response.ok && (await response.json()) === null) router.refresh()
      } catch {
        // A failed renewal does not authorize anything; the next request verifies again.
      } finally {
        refreshing = false
      }
    }
    void renew()
    const timer = window.setInterval(renew, intervalSeconds * 1000)
    document.addEventListener("visibilitychange", renew)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", renew)
    }
  }, [intervalSeconds, router])
  return null
}
