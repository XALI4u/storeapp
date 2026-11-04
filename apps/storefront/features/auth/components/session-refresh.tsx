"use client"
import { useEffect } from "react"
import { AUTH_URLS } from "@workspace/auth/paths"
import { useRouter } from "@/i18n/navigation"
export function SessionRefresh({
  intervalSeconds,
}: {
  intervalSeconds: number
}) {
  const router = useRouter()
  useEffect(() => {
    const controller = new AbortController()
    let running = false
    async function refresh() {
      if (running || document.visibilityState !== "visible") return
      running = true
      try {
        const response = await fetch(AUTH_URLS.session, {
          cache: "no-store",
          signal: controller.signal,
        })
        if (
          response.status === 401 ||
          (response.ok && (await response.json()) === null)
        )
          router.refresh()
      } catch {
        /* Every protected request still verifies the session. */
      } finally {
        running = false
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, intervalSeconds * 1000)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [intervalSeconds, router])
  return null
}
